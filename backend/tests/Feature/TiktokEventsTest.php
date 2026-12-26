<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** tiktok-events: browser → our server → TikTok Events API, off unless fully set up. */
class TiktokEventsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function setting(string $key, array $value): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => $key, 'value' => json_encode($value)]], ['key'], ['value']);
    }

    private function on(): void
    {
        $this->setting('tracking_hub', ['tiktok' => ['enabled' => true, 'pixel_id' => 'CABC123XYZ99', 'events_api' => true]]);
        $this->setting('tracking_secrets', ['tiktok_access_token' => 'SECRET-TOKEN']);
    }

    private function send(array $body)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/tiktok-events', $body);
    }

    public function test_does_nothing_until_set_up(): void
    {
        Http::fake();
        $this->send(['event' => 'AddToCart', 'params' => []])->assertOk()->assertJson(['skipped' => 'off']);
        $this->setting('tracking_hub', ['tiktok' => ['enabled' => true, 'pixel_id' => 'CABC123XYZ99', 'events_api' => true]]);
        $this->send(['event' => 'AddToCart', 'params' => []])->assertOk()->assertJson(['skipped' => 'no_token']);
        Http::assertNothingSent();
    }

    public function test_unknown_event_is_refused(): void
    {
        $this->on();
        Http::fake();
        $this->send(['event' => 'Hack'])->assertStatus(400);
        Http::assertNothingSent();
    }

    public function test_the_browser_can_never_report_a_purchase(): void
    {
        $this->on();
        Http::fake();
        $this->send(['event' => 'CompletePayment', 'params' => ['value' => 5000]])->assertStatus(400);
        Http::assertNothingSent();
    }

    public function test_browser_event_is_relayed_with_event_id_and_no_contact_details(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 0], 200)]);
        $res = $this->send(['event' => 'AddToCart', 'event_id' => 'e1', 'url' => 'https://zabely.com/p/x', 'ttclid' => 'tt1',
            'params' => ['value' => 2999, 'contents' => [['content_id' => 'p1', 'quantity' => 2, 'price' => 1499.5]]], 'customer' => ['phone' => '01712345678']]);
        $res->assertOk()->assertJson(['ok' => true]);
        $this->assertStringNotContainsString('SECRET-TOKEN', $res->getContent());
        Http::assertSent(fn ($r) => $r->hasHeader('Access-Token', 'SECRET-TOKEN') && $r['event_source_id'] === 'CABC123XYZ99'
            && $r['data'][0]['event'] === 'AddToCart' && $r['data'][0]['event_id'] === 'e1' && $r['data'][0]['user']['ttclid'] === 'tt1'
            && ! isset($r['data'][0]['user']['phone']));
    }

    private function order(string $status): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678', 'email' => ' Rahim@Example.com ']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'order_number' => (string) random_int(1000, 9999999), 'customer_id' => $customer, 'customer_name' => 'Rahim',
            'customer_phone' => '01712345678', 'customer_address' => 'Mirpur', 'shipping_zone' => 'inside_dhaka', 'status' => $status, 'subtotal' => 2999, 'total' => 2999,
            'created_at' => now('UTC')->subHour()->format('Y-m-d H:i:s'), 'updated_at' => now('UTC')->subMinutes(30)->format('Y-m-d H:i:s')]);
        $product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $product, 'name_en' => 'Stool', 'slug' => 'stool-'.substr($id, 0, 8), 'price' => 1499.5]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $product, 'product_name' => 'Stool', 'product_price' => 1499.5, 'quantity' => 2, 'total' => 2999]);

        return $id;
    }

    public function test_only_confirmed_orders_are_reported_once_with_hashed_contact(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 0], 200)]);
        $pending = $this->order('pending');
        $cancelled = $this->order('cancelled');
        $confirmed = $this->order('confirmed');

        $this->artisan('zabely:send-ad-purchases')->assertSuccessful();
        Http::assertSentCount(1);
        Http::assertSent(function ($r) use ($confirmed) {
            $d = $r['data'][0];

            return $d['event'] === 'CompletePayment' && $d['event_id'] === 'purchase_'.$confirmed
                && $d['user']['phone'] === hash('sha256', '+8801712345678') && $d['user']['email'] === hash('sha256', 'rahim@example.com')
                && $d['properties']['value'] == 2999 && $d['properties']['currency'] === 'BDT'
                && ! str_contains(json_encode($d), '01712345678');
        });
        $this->assertSame(['sent'], DB::table('ad_purchase_events')->pluck('status')->all());
        $this->assertSame(0, DB::table('ad_purchase_events')->whereIn('order_id', [$pending, $cancelled])->count());

        $this->artisan('zabely:send-ad-purchases')->assertSuccessful();
        Http::assertSentCount(1);
    }

    public function test_a_failed_send_is_kept_for_retry_and_nothing_is_sent_when_off(): void
    {
        $this->order('confirmed');
        Http::fake();
        $this->artisan('zabely:send-ad-purchases')->assertSuccessful();
        Http::assertNothingSent();

        $this->on();
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 40001, 'message' => 'bad token'], 200)]);
        $this->artisan('zabely:send-ad-purchases')->assertSuccessful();
        $row = DB::table('ad_purchase_events')->first();
        $this->assertSame('failed', $row->status);
        $this->assertSame('bad token', $row->error_message);
        $this->assertSame(0, (int) $row->retry_count);
    }

    public function test_tiktok_rejection_is_reported(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 40001, 'message' => 'bad token'], 200)]);
        $this->send(['event' => 'Search', 'params' => ['query' => 'stool']])->assertStatus(502)->assertJson(['ok' => false]);
    }

    public function test_phone_normalising(): void
    {
        $this->assertSame('+8801712345678', \App\Functions\TiktokEvents::phoneE164('+880 1712-345678'));
        $this->assertSame('+8801712345678', \App\Functions\TiktokEvents::phoneE164('01712345678'));
        $this->assertNull(\App\Functions\TiktokEvents::phoneE164('12345'));
    }
}
