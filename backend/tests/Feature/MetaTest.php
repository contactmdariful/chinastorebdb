<?php

namespace Tests\Feature;

use App\Support\Meta\MetaMatching;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** meta-capi, fb-purchase-event, the server OrderPlaced from place-order, and parity with the TypeScript. */
class MetaTest extends TestCase
{
    use RefreshDatabase;

    private array $graph = ['events_received' => 1, 'fbtrace_id' => 'X'];

    private int $graphStatus = 200;

    /** Optional per-request answer from "Facebook" (takes the request). */
    private ?\Closure $graphFn = null;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        Http::fake(['graph.facebook.com/*' => fn ($r) => $this->graphFn ? ($this->graphFn)($r) : Http::response($this->graph, $this->graphStatus), '*' => Http::response([], 404)]);
    }

    private function configure(array $config = [], ?array $secrets = ['capi_access_token' => 'EAAG-TOKEN']): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config',
            'value' => json_encode($config + ['pixel_id' => '111', 'dataset_id' => '222', 'server_capi_enabled' => true, 'purchase_customer_matching' => true])]);
        if ($secrets !== null) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_secrets', 'value' => json_encode($secrets)]);
        }
    }

    private function sentEvents(): array
    {
        return Http::recorded(fn ($r) => str_contains($r->url(), 'graph.facebook.com'))->map(fn ($p) => json_decode($p[0]->body(), true)['data'][0])->values()->all();
    }

    public function test_matching_helpers_match_the_typescript(): void
    {
        $f = json_decode(file_get_contents(base_path('tests/fixtures/meta-parity.json')), true);
        $e = fn ($v) => json_encode($v === [] ? new \stdClass : $v, JSON_UNESCAPED_UNICODE);
        foreach ($f['customers'] as $c) {
            $this->assertSame($e($c['normalized']), $e(MetaMatching::normalizeCustomer($c['input'])), json_encode($c['input'], JSON_UNESCAPED_UNICODE));
            $this->assertSame($c['district'], MetaMatching::districtFromAddress($c['input']['address'] ?? null));
            $this->assertSame($e($c['split']), $e(MetaMatching::splitName($c['input']['name'] ?? null)));
        }
        foreach ($f['phones'] as [$in, $out]) {
            $this->assertSame($out, MetaMatching::phone($in));
        }
        foreach ($f['matching'] as $m) {
            $this->assertSame($e($m['result']), $e(MetaMatching::matchingData($m['body'], $m['allowed'])));
        }
        foreach ($f['visitors'] as $v) {
            $this->assertSame($e($v['result']), $e(MetaMatching::originalVisitor($v['order'], $f['now'])));
        }
    }

    public function test_returning_buyer_is_matched_from_the_server_cookie_only(): void
    {
        $this->configure();
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'মোঃ রহিম উদ্দিন', 'phone' => '8801712345678', 'address' => 'Chandina, Comilla']);
        $cookie = \App\Support\Meta\ReturningCustomer::cookie($cust, 'chinastorebdb.com');
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertStringNotContainsString('8801712345678', $cookie->getValue());
        $ev = ['event_name' => 'ViewContent', 'event_id' => 'vc_rc', 'event_source_url' => 'https://chinastorebdb.com/product/rack',
            'user_data' => ['external_id' => 'device-abc123'], 'server_customer_id' => (string) Str::uuid()]; // a page cannot claim a customer
        $this->withCredentials()->withUnencryptedCookie('zb_cid', $cookie->getValue())->postJson('/functions/v1/meta-capi', $ev)->assertOk();
        $u = $this->sentEvents()[0]['user_data'];
        $this->assertSame([hash('sha256', '8801712345678')], $u['ph']);
        $this->assertSame([hash('sha256', 'cumilla')], $u['ct']);
        $this->assertSame([hash('sha256', '3510')], $u['zp']);
        $this->assertSame([hash('sha256', 'device-abc123'), hash('sha256', 'zb_cust_8801712345678')], $u['external_id']);

        // A forged or missing cookie adds nothing
        $this->withCredentials()->withUnencryptedCookie('zb_cid', $cust.'.'.str_repeat('0', 32))->postJson('/functions/v1/meta-capi', ['event_id' => 'vc_2'] + $ev)->assertOk();
        $this->assertArrayNotHasKey('ph', $this->sentEvents()[1]['user_data']);
    }

    public function test_browser_event_is_forwarded_with_hashed_matching(): void
    {
        $this->configure();
        $fbp = 'fb.1.'.((int) (microtime(true) * 1000) - 5000).'.42';
        $r = $this->withHeaders(['User-Agent' => 'Server-UA'])->postJson('/functions/v1/meta-capi', [
            'event_name' => 'AddToCart', 'event_id' => 'atc_1', 'event_time' => time() - 30, 'event_source_url' => 'https://chinastorebdb.com/product/rack?phone=0171',
            'client_user_agent' => 'Mozilla/5.0 Page', 'user_data' => ['fbp' => $fbp, 'ph' => '01712345678'],
            'matching_fields' => ['external_id' => 'device-abc123'], 'custom_data' => ['value' => 499, 'currency' => 'BDT', 'content_ids' => ['p1']],
        ])->assertOk();
        $this->assertSame(['success' => true, 'status' => 200, 'meta_response' => $this->graph, 'endpoint_used' => 'dataset_id'], $r->json());
        Http::assertSent(fn (HttpRequest $q) => str_starts_with($q->url(), 'https://graph.facebook.com/v26.0/222/events?access_token=EAAG-TOKEN'));
        $ev = $this->sentEvents()[0];
        $this->assertSame(['AddToCart', 'atc_1', 'website', 'https://chinastorebdb.com/product/rack', ['value' => 499, 'currency' => 'BDT', 'content_ids' => ['p1']]],
            [$ev['event_name'], $ev['event_id'], $ev['action_source'], $ev['event_source_url'], $ev['custom_data']]);
        $this->assertSame([hash('sha256', '8801712345678')], $ev['user_data']['ph']);
        $this->assertSame([hash('sha256', 'device-abc123')], $ev['user_data']['external_id']);
        $this->assertSame([$fbp, 'Mozilla/5.0 Page'], [$ev['user_data']['fbp'], $ev['user_data']['client_user_agent']]);
        $this->assertArrayHasKey('client_ip_address', $ev['user_data']);
    }

    private function extraPixel(string $id = '3333333', ?string $token = 'EAAG-EXTRA', array $flags = []): void
    {
        $row = DB::table('site_settings')->where('key', 'meta_tracking_config')->first();
        $c = json_decode($row->value, true);
        $c['extra_pixels'] = [$flags + ['id' => $id, 'browser' => true, 'server' => true]];
        DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode($c)]);
        if ($token !== null) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_extra_capi_'.$id, 'value' => json_encode(['token' => $token])]);
        }
    }

    public function test_additional_pixel_gets_the_same_server_event_and_never_affects_the_main_one(): void
    {
        $this->configure();
        $this->extraPixel();
        $this->graphFn = fn (HttpRequest $q) => str_contains($q->url(), '/3333333/') ? Http::response(['error' => ['message' => 'bad token']], 400) : Http::response($this->graph, 200);
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'AddToCart', 'event_id' => 'atc_9', 'custom_data' => ['value' => 1, 'currency' => 'BDT']])
            ->assertOk()->assertJsonPath('success', true);
        $urls = Http::recorded(fn ($r) => str_contains($r->url(), 'graph.facebook.com'))->map(fn ($p) => $p[0]->url())->values()->all();
        $this->assertCount(2, $urls);
        $this->assertStringStartsWith('https://graph.facebook.com/v26.0/222/events?access_token=EAAG-TOKEN', $urls[0]);
        $this->assertStringStartsWith('https://graph.facebook.com/v26.0/3333333/events?access_token=EAAG-EXTRA', $urls[1]);
        $this->assertSame(['atc_9', 'atc_9'], array_column($this->sentEvents(), 'event_id'));
    }

    public function test_additional_pixel_is_skipped_without_token_when_server_is_off_for_it_and_for_test_events(): void
    {
        $this->configure();
        $this->extraPixel('3333333', null);
        $this->extraPixel('4444444', 'EAAG-X4', ['server' => false]);
        \App\Support\Meta\MetaCapi::send(['event_name' => 'PageView', 'event_id' => 'pv_a'], '203.0.113.10', 'UA');
        $this->assertCount(1, Http::recorded());
        DB::table('site_settings')->where('key', 'like', 'meta_extra_capi_%')->delete();
        $this->extraPixel('5555555', 'EAAG-X5');
        \App\Support\Meta\MetaCapi::send(['event_name' => 'PageView', 'event_id' => 'pv_b'], '203.0.113.10', 'UA', null, 'TEST99');
        $this->assertCount(2, Http::recorded()); // the test event went to the main Pixel only
    }

    public function test_main_pixel_failure_sends_nothing_to_the_additional_pixel(): void
    {
        $this->configure();
        $this->extraPixel();
        $this->graphStatus = 500;
        \App\Support\Meta\MetaCapi::send(['event_name' => 'PageView', 'event_id' => 'pv_c'], '203.0.113.10', 'UA');
        $this->assertCount(1, Http::recorded());
    }

    public function test_test_event_code_only_from_server_code_never_from_the_request(): void
    {
        $this->configure();
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'pv_1', 'test_event_code' => 'TEST1'])->assertOk();
        \App\Support\Meta\MetaCapi::send(['event_name' => 'PageView', 'event_id' => 'pv_2'], '203.0.113.10', 'UA', null, 'TEST99');
        $bodies = [];
        Http::assertSent(function (HttpRequest $q) use (&$bodies) {
            $bodies[] = json_decode($q->body(), true);

            return true;
        });
        $this->assertArrayNotHasKey('test_event_code', $bodies[0]);
        $this->assertSame('TEST99', $bodies[1]['test_event_code']);
    }

    public function test_queued_browser_events_go_out_in_one_batch_with_the_same_event_data(): void
    {
        config(['services.meta_capi_queue' => true]);
        $this->configure();
        $ev = ['event_name' => 'ViewContent', 'event_time' => time() - 10, 'event_source_url' => 'https://chinastorebdb.com/product/rack',
            'client_user_agent' => 'Mozilla/5.0 Page', 'user_data' => ['ph' => '01712345678'], 'custom_data' => ['value' => 499, 'currency' => 'BDT']];
        foreach ([1, 2, 3] as $i) {
            $this->postJson('/functions/v1/meta-capi', $ev + ['event_id' => "vc_$i"])->assertStatus(202)->assertExactJson(['success' => true, 'queued' => true]);
        }
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView'])->assertStatus(400);
        Http::assertNothingSent();
        $this->assertSame(3, DB::table('meta_event_queue')->count());

        $this->artisan('zabely:send-meta-events')->assertSuccessful();
        $calls = Http::recorded(fn ($r) => str_contains($r->url(), 'graph.facebook.com'));
        $this->assertCount(1, $calls);
        $data = json_decode($calls[0][0]->body(), true)['data'];
        $this->assertSame(['vc_1', 'vc_2', 'vc_3'], array_column($data, 'event_id'));
        $this->assertSame([hash('sha256', '8801712345678')], $data[0]['user_data']['ph']);
        $this->assertSame('Mozilla/5.0 Page', $data[0]['user_data']['client_user_agent']);
        $this->assertArrayHasKey('client_ip_address', $data[0]['user_data']);
        $this->assertSame($ev['event_time'], $data[0]['event_time']);
        $this->assertSame(0, DB::table('meta_event_queue')->count());
        // Each sent event is logged for Admin → Meta events, with Meta's answer
        $this->assertSame(3, DB::table('meta_event_log')->where('event_name', 'ViewContent')->where('source', 'browser')->where('success', 1)->where('event_url', '/product/rack')->count());

        // Facebook down (or a token problem): kept and retried, however many runs; dropped only past Meta's 7-day window
        $this->graphStatus = 503;
        $this->postJson('/functions/v1/meta-capi', $ev + ['event_id' => 'vc_4'])->assertStatus(202);
        foreach (range(1, 6) as $i) {
            \App\Support\Meta\MetaCapi::flushQueue();
        }
        $this->assertSame(1, DB::table('meta_event_queue')->count());
        $this->graphStatus = 400;
        $this->graph = ['error' => ['message' => 'Error validating access token', 'type' => 'OAuthException', 'code' => 190]];
        \App\Support\Meta\MetaCapi::flushQueue();
        $this->assertSame(1, DB::table('meta_event_queue')->count());
        DB::table('meta_event_queue')->update(['created_at' => now()->subDays(7)]);
        $this->assertSame([0, 1], \App\Support\Meta\MetaCapi::flushQueue());
        $this->assertSame(0, DB::table('meta_event_queue')->count());
        $this->graphStatus = 200;
        $this->graph = ['events_received' => 1, 'fbtrace_id' => 'X'];

        // Tracking switched off: nothing is queued, same answer as before
        DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode(['pixel_id' => '111', 'server_capi_enabled' => false])]);
        $this->postJson('/functions/v1/meta-capi', $ev + ['event_id' => 'vc_5'])->assertOk()->assertExactJson(['message' => 'Server CAPI is disabled']);
        $this->assertSame(0, DB::table('meta_event_queue')->count());
    }

    public function test_missing_fbc_and_fbp_come_from_the_pages_own_cookies(): void
    {
        config(['services.meta_capi_queue' => true]);
        $this->configure();
        $ms = (int) floor(microtime(true) * 1000) - 60_000;
        $ev = ['event_name' => 'PageView', 'event_time' => time() - 5, 'event_source_url' => 'https://chinastorebdb.com/'];
        $this->withCredentials()->withUnencryptedCookies(['_fbc' => "fb.1.$ms.AbC_123", '_fbp' => "fb.1.$ms.987654321"])
            ->postJson('/functions/v1/meta-capi', $ev + ['event_id' => 'pv_1', 'user_data' => []])->assertStatus(202);
        // what the page sent wins; a malformed cookie is ignored
        $this->withCredentials()->withUnencryptedCookies(['_fbc' => "fb.1.$ms.FromCookie", '_fbp' => 'junk'])
            ->postJson('/functions/v1/meta-capi', $ev + ['event_id' => 'pv_2', 'user_data' => ['fbc' => "fb.1.$ms.FromPage"]])->assertStatus(202);
        \App\Support\Meta\MetaCapi::flushQueue();
        $data = collect(json_decode(Http::recorded(fn ($r) => str_contains($r->url(), 'graph.facebook.com'))[0][0]->body(), true)['data'])->keyBy('event_id');
        $this->assertSame(["fb.1.$ms.AbC_123", "fb.1.$ms.987654321"], [$data['pv_1']['user_data']['fbc'], $data['pv_1']['user_data']['fbp']]);
        $this->assertSame("fb.1.$ms.FromPage", $data['pv_2']['user_data']['fbc']);
        $this->assertArrayNotHasKey('fbp', $data['pv_2']['user_data']);
    }

    public function test_one_bad_event_no_longer_drops_the_whole_batch(): void
    {
        config(['services.meta_capi_queue' => true]);
        $this->configure();
        // Facebook refuses any call that carries the bad event, as it does with an invalid parameter
        $this->graphFn = function ($r) {
            $ids = array_column(json_decode($r->body(), true)['data'], 'event_id');

            return in_array('bad', $ids, true)
                ? Http::response(['error' => ['message' => 'Invalid parameter', 'type' => 'OAuthException', 'code' => 100]], 400)
                : Http::response(['events_received' => count($ids)], 200);
        };
        $ev = ['event_name' => 'PageView', 'event_time' => time() - 5, 'event_source_url' => 'https://chinastorebdb.com/'];
        foreach (['a', 'b', 'bad', 'c', 'd', 'e', 'f'] as $id) {
            $this->postJson('/functions/v1/meta-capi', $ev + ['event_id' => $id])->assertStatus(202);
        }
        $this->assertSame([6, 1], \App\Support\Meta\MetaCapi::flushQueue());
        $this->assertSame(0, DB::table('meta_event_queue')->count());
        $delivered = Http::recorded(fn ($r) => str_contains($r->url(), 'graph.facebook.com'))
            ->filter(fn ($p) => $p[1]->successful())
            ->flatMap(fn ($p) => array_column(json_decode($p[0]->body(), true)['data'], 'event_id'))->sort()->values()->all();
        $this->assertSame(['a', 'b', 'c', 'd', 'e', 'f'], $delivered);
        // Logged once each: six sent, the bad one failed
        $this->assertSame(6, DB::table('meta_event_log')->where('success', 1)->count());
        $this->assertSame(['bad'], DB::table('meta_event_log')->where('success', 0)->pluck('event_id')->all());
    }

    public function test_server_sends_a_purchase_the_staff_browser_missed_and_retries_failures(): void
    {
        $this->configure();
        $old = now('UTC')->subMinutes(10)->format('Y-m-d H:i:s.u');
        $missed = $this->order('confirmed', ['updated_at' => $old]);
        $fresh = $this->order('confirmed', ['order_number' => '190']); // just confirmed: the staff screen sends it
        $pending = $this->order('pending', ['order_number' => '191', 'updated_at' => $old]);
        $cancelled = $this->order('cancelled', ['order_number' => '192', 'updated_at' => $old]);
        $deleted = $this->order('delivered', ['order_number' => '193', 'updated_at' => $old, 'is_deleted' => 1]);

        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertSame(["purchase_$missed"], array_column($this->sentEvents(), 'event_id'));
        $this->assertSame('sent', DB::table('fb_purchase_events')->where('order_id', $missed)->value('status'));
        foreach ([$fresh, $pending, $cancelled, $deleted] as $id) {
            $this->assertNull(DB::table('fb_purchase_events')->where('order_id', $id)->value('status'));
        }
        // Already sent: never again
        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertCount(1, $this->sentEvents());

        // Meta refuses: recorded as failed, retried only after the pause
        $this->graphStatus = 500;
        DB::table('orders')->where('id', $fresh)->update(['updated_at' => $old]);
        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertSame(['failed', 0], [DB::table('fb_purchase_events')->where('order_id', $fresh)->value('status'), (int) DB::table('fb_purchase_events')->where('order_id', $fresh)->value('retry_count')]);
        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertCount(2, $this->sentEvents()); // not yet: still within the pause
        $this->graphStatus = 200;
        DB::table('fb_purchase_events')->where('order_id', $fresh)->update(['last_retry_at' => now('UTC')->subMinutes(30)->format('Y-m-d H:i:s.u')]);
        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertSame('sent', DB::table('fb_purchase_events')->where('order_id', $fresh)->value('status'));
        $this->assertSame("purchase_$fresh", $this->sentEvents()[2]['event_id']);

        // Tracking off: nothing is sent
        $off = $this->order('confirmed', ['order_number' => '194', 'updated_at' => $old]);
        DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode(['pixel_id' => '111', 'server_capi_enabled' => false])]);
        $this->artisan('zabely:send-purchases')->assertSuccessful();
        $this->assertNull(DB::table('fb_purchase_events')->where('order_id', $off)->value('status'));
    }

    public function test_matching_off_keeps_only_visitor_identity_and_time_is_clamped(): void
    {
        $this->configure(['purchase_customer_matching' => false, 'dataset_id' => null]);
        $r = $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'pv', 'event_time' => time() + 999,
            'user_data' => ['ph' => '01712345678'], 'matching_fields' => ['external_id' => 'device-abc123'], 'custom_data' => []]);
        $this->assertSame('pixel_id', $r->json('endpoint_used'));
        $ev = $this->sentEvents()[0];
        $this->assertArrayNotHasKey('ph', $ev['user_data']);
        $this->assertArrayHasKey('external_id', $ev['user_data']);
        $this->assertArrayNotHasKey('custom_data', $ev);
        $this->assertSame('https://chinastorebdb.com', $ev['event_source_url']);
        $this->assertLessThanOrEqual(time(), $ev['event_time']);
    }

    public function test_meta_capi_configuration_answers(): void
    {
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView'])->assertStatus(400);
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'x'])->assertStatus(404)->assertJson(['error' => 'Meta tracking config not found']);
        $this->configure(['capi_access_token' => 'PUBLIC-ROW-TOKEN'], null); // the public row is never a token source
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'x'])->assertStatus(400)->assertJson(['error' => 'Pixel ID or Access Token not configured']);
        DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode(['server_capi_enabled' => false])]);
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'x'])->assertOk()->assertExactJson(['message' => 'Server CAPI is disabled']);
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'OrderPlaced', 'event_id' => 'order_x', 'order_dispatch_signature' => 'abc'])->assertStatus(403);
        $this->call('POST', '/functions/v1/meta-capi', [], [], [], ['CONTENT_TYPE' => 'application/json'], 'nope')->assertStatus(202)->assertJson(['skipped' => true]);
        $this->assertCount(0, $this->sentEvents());
    }

    public function test_meta_capi_refuses_purchases_and_unknown_events(): void
    {
        config(['services.meta_capi_queue' => true]);
        $this->configure();
        foreach (['Purchase', 'Lead', 'CompleteRegistration'] as $name) {
            $this->postJson('/functions/v1/meta-capi', ['event_name' => $name, 'event_id' => 'x_'.$name, 'custom_data' => ['value' => 99999, 'currency' => 'BDT']])
                ->assertStatus(202)->assertExactJson(['success' => false, 'skipped' => true, 'reason' => 'Event not accepted']);
        }
        $this->postJson('/functions/v1/meta-capi', ['event_name' => 'PageView', 'event_id' => 'big', 'custom_data' => ['x' => str_repeat('a', 40000)]])
            ->assertStatus(202)->assertJson(['reason' => 'Event too large']);
        $this->assertSame(0, DB::table('meta_event_queue')->count());
        foreach (\App\Functions\MetaCapiFunction::BROWSER_EVENTS as $name) {
            $this->postJson('/functions/v1/meta-capi', ['event_name' => $name, 'event_id' => 'ok_'.$name])->assertStatus(202)->assertJson(['queued' => true]);
        }
    }

    public function test_place_order_sends_the_one_server_orderplaced(): void
    {
        $this->configure();
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        $clickMs = (int) (microtime(true) * 1000) - 60_000;
        $fbc = 'fb.1.'.$clickMs.'.IwAR1';
        $body = [
            'request_id' => (string) Str::uuid(), 'name' => 'Rahim', 'phone' => '01712345678', 'address' => 'Mirpur 10, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $p, 'quantity' => 2]], 'requires_advance_payment' => false,
            'advance_payment_amount' => 0, 'risk_score' => 0, 'is_flagged' => false,
            'meta_context' => ['event_source_url' => 'https://chinastorebdb.com/checkout', 'fbc' => $fbc, 'external_id' => 'device-abc123',
                'click_observed_at' => $clickMs, 'matching_fields' => ['ph' => '01712345678', 'fn' => 'rahim']],
        ];
        $r = $this->withHeaders(['User-Agent' => 'Customer-Phone-UA'])->postJson('/functions/v1/place-order', $body)->assertOk();
        $this->assertTrue($r->json('metaServerOrderPlaced'));
        $orderId = $r->json('orderId');
        $events = $this->sentEvents();
        $this->assertCount(1, $events);
        $ev = $events[0];
        $this->assertSame(['OrderPlaced', "order_$orderId", 'https://chinastorebdb.com/checkout', ['value' => 1080, 'currency' => 'BDT', 'order_id' => $r->json('orderNumber')]],
            [$ev['event_name'], $ev['event_id'], $ev['event_source_url'], $ev['custom_data']]);
        $this->assertSame([$fbc, 'Customer-Phone-UA', [hash('sha256', '8801712345678')]], [$ev['user_data']['fbc'], $ev['user_data']['client_user_agent'], $ev['user_data']['ph']]);
        $o = DB::table('orders')->where('id', $orderId)->first();
        $this->assertSame(['https://chinastorebdb.com/checkout', 'Customer-Phone-UA'], [$o->meta_checkout_url, $o->meta_client_user_agent]);
        $this->assertSame($o->ip_address, $ev['user_data']['client_ip_address']);

        // Retry of the same checkout: no second OrderPlaced.
        $again = $this->postJson('/functions/v1/place-order', $body)->assertOk();
        $this->assertSame([true, true], [$again->json('idempotent'), $again->json('metaServerOrderPlaced')]); // the page still skips its copy
        $this->assertCount(1, $this->sentEvents());
    }

    private function staff(?string $role = 'staff'): array
    {
        $id = (string) Str::uuid();
        $email = 'u-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        if ($role) {
            DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        }
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(string $status = 'confirmed', array $over = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678', 'email' => 'Rahim@Example.com']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'order_number' => '185', 'customer_id' => $customer, 'customer_name' => 'Md. Rahim Uddin',
            'customer_phone' => '8801712345678', 'customer_address' => 'House 12, Mirpur, Dhaka', 'shipping_zone' => 'inside_dhaka', 'status' => $status,
            'subtotal' => 1000, 'total' => 1060, 'device_id' => 'device-abc123', 'ip_address' => '203.0.113.5', 'meta_checkout_url' => 'https://chinastorebdb.com/checkout'], $over));
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack-'.Str::random(5), 'price' => 500]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $p, 'product_name' => 'Rack', 'product_price' => 500, 'quantity' => 2, 'total' => 1000]);

        return $id;
    }

    public function test_purchase_once_per_confirmed_order_by_staff(): void
    {
        $this->configure();
        $id = $this->order();
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id])->assertStatus(401);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id], $this->staff(null))->assertStatus(403);
        $h = $this->staff();

        $r = $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id], $h)->assertOk();
        $this->assertSame(['success' => true, 'status' => 'sent', 'event_id' => "purchase_$id", 'test_mode' => false, 'meta_response' => $this->graph], $r->json());
        $ev = $this->sentEvents()[0];
        $this->assertSame(['Purchase', 'https://chinastorebdb.com/checkout', 1060, 2, '185', 'product'],
            [$ev['event_name'], $ev['event_source_url'], $ev['custom_data']['value'], $ev['custom_data']['num_items'], $ev['custom_data']['order_id'], $ev['custom_data']['content_type']]);
        $this->assertSame([['id' => $ev['custom_data']['content_ids'][0], 'quantity' => 2, 'item_price' => 500]], $ev['custom_data']['contents']);
        $u = $ev['user_data'];
        $this->assertSame([hash('sha256', '8801712345678'), hash('sha256', 'rahim'), hash('sha256', 'uddin'), hash('sha256', 'dhaka'), hash('sha256', 'dhaka'),
            hash('sha256', 'rahim@example.com'), hash('sha256', 'device-abc123'), hash('sha256', 'bd'), '203.0.113.5'],
            [$u['ph'][0], $u['fn'][0], $u['ln'][0], $u['ct'][0], $u['st'][0], $u['em'][0], $u['external_id'][0], $u['country'][0], $u['client_ip_address']]);
        $row = DB::table('fb_purchase_events')->where('order_id', $id)->first();
        $this->assertSame(['sent', "purchase_$id", 0], [$row->status, $row->event_id, (int) $row->retry_count]);

        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id], $h)->assertOk()->assertJson(['status' => 'already_sent']);
        $this->assertCount(1, $this->sentEvents());
    }

    public function test_purchase_skips_and_failures(): void
    {
        $this->configure();
        $h = $this->staff();
        $pending = $this->order('pending');
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $pending], $h)->assertOk()
            ->assertJson(['success' => false, 'status' => 'skipped', 'reason' => 'Order status "pending" is not a purchase']);

        $old = $this->order('confirmed', ['order_number' => '186', 'created_at' => '2026-11-20 10:00:00.000000']);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $old], $h)->assertOk()->assertJson(['reason' => 'Earlier orders are not resent']);

        $this->graphStatus = 400;
        $this->graph = ['error' => ['message' => 'Invalid parameter']];
        $bad = $this->order('confirmed', ['order_number' => '187']);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $bad], $h)->assertStatus(502)->assertJson(['status' => 'failed', 'error' => 'Invalid parameter']);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $bad], $h)->assertStatus(502);
        $row = DB::table('fb_purchase_events')->where('order_id', $bad)->first();
        $this->assertSame(['failed', 1], [$row->status, (int) $row->retry_count]);
        $this->assertSame(['error' => ['message' => 'Invalid parameter']], json_decode($row->error_message, true));

        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => 'nope'], $h)->assertStatus(400);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => (string) Str::uuid()], $h)->assertStatus(404);
    }

    public function test_one_time_resend_with_customer_details(): void
    {
        $this->configure();
        $h = $this->staff();
        $id = $this->order();
        DB::table('fb_purchase_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'event_id' => "purchase_$id", 'status' => 'sent',
            'payload' => json_encode(['user_data' => ['country' => ['x']]])]);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id], $h)->assertJson(['status' => 'already_sent']);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id, 'with_customer_details' => true], $h)->assertOk()
            ->assertJson(['status' => 'sent', 'event_id' => "purchase_{$id}_cd"]);
        $this->postJson('/functions/v1/fb-purchase-event', ['order_id' => $id, 'with_customer_details' => true], $h)->assertJson(['status' => 'already_sent']);
        $this->assertCount(1, $this->sentEvents());
    }
}
