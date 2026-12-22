<?php

namespace Tests\Feature;

use App\Support\Courier\CourierDb;
use App\Support\Courier\CourierReturn;
use App\Support\Courier\CourierStatus;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Courier status rules, apply_courier_status, sync-courier-status, returns and courier-webhook. */
class CourierSyncTest extends TestCase
{
    use RefreshDatabase;

    private string $steadfast;

    private string $pathao;

    private string $product;

    private string $variant;

    /** What the fake couriers answer, by URL fragment (a second Http::fake would not replace the first). */
    private array $replies = [];

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->steadfast = (string) Str::uuid();
        $this->pathao = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $this->steadfast, 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'SF-KEY', 'api_secret' => 'SF-SECRET', 'is_active' => 1]);
        DB::table('couriers')->insert(['id' => $this->pathao, 'name' => 'Pathao', 'code' => 'pathao', 'api_key' => 'P-ID', 'api_secret' => 'P-SECRET', 'is_active' => 1,
            'webhook_token' => 'PATHAOTOKEN', 'settings' => json_encode(['username' => 'm@example.com', 'password' => 'pw'])]);
        $this->product = (string) Str::uuid();
        $this->variant = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $this->product, 'stock' => 3]);
        Http::fake(function ($request) {
            foreach ($this->replies as $fragment => $reply) {
                if (str_contains($request->url(), $fragment)) {
                    return is_callable($reply) ? $reply($request) : $reply;
                }
            }

            return Http::response(['message' => 'not faked'], 404);
        });
    }

    private function order(string $status = 'shipped', array $over = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'order_number' => (string) random_int(100, 99999), 'customer_id' => $customer,
            'customer_name' => 'Rahim', 'customer_phone' => '8801712345678', 'customer_address' => 'Mirpur', 'shipping_zone' => 'inside_dhaka',
            'status' => $status, 'subtotal' => 1000, 'total' => 1060, 'courier_id' => $this->steadfast, 'consignment_id' => 'C'.random_int(1000, 999999),
            'tracking_code' => 'T'.random_int(1000, 999999)], $over));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $this->product, 'product_name' => 'Rack',
            'product_price' => 500, 'quantity' => 2, 'total' => 1000]);

        return $id;
    }

    private function orderStatus(string $id): string
    {
        return DB::table('orders')->where('id', $id)->value('status');
    }

    public function test_status_rules(): void
    {
        $c = CourierStatus::classify('steadfast', ' Delivered ');
        $this->assertSame(['final_delivered', 'delivered', 'delivered', 'Delivered'], [$c['outcome'], $c['target'], $c['knownStatus'], $c['rawStatus']]);
        $this->assertSame('provisional', CourierStatus::classify('steadfast', 'delivered_approval_pending')['outcome']);
        $this->assertSame(['partial', 'partial_delivered'], [CourierStatus::classify('pathao', 'Partial Delivery')['outcome'], CourierStatus::classify('pathao', 'Partial Delivery')['target']]);
        $this->assertSame(['unknown', null, 'missing'], [CourierStatus::classify('redx', null)['outcome'], CourierStatus::classify('redx', null)['target'], CourierStatus::classify('redx', null)['rawStatus']]);
        $this->assertTrue(CourierStatus::isKnown('steadfast', 'in_transit'));
        $this->assertFalse(CourierStatus::isKnown('steadfast', 'In_Transit'));
    }

    public function test_apply_rules_and_audit(): void
    {
        $id = $this->order('confirmed');
        $apply = fn (string $raw, string $source = 'webhook') => CourierStatus::applyWebhook($id, CourierStatus::classify('steadfast', $raw));

        $this->assertSame(['result' => 'applied', 'reason' => null, 'previous_status' => 'confirmed', 'status' => 'shipped'], $apply('in_transit'));
        $this->assertSame('duplicate', $apply('in_transit')['result']);
        $this->assertSame(['ignored', 'not_final_provisional'], array_values(array_intersect_key($apply('delivered_approval_pending'), array_flip(['result', 'reason']))));
        $this->assertSame('applied', $apply('delivered')['result']);
        $this->assertSame('delivered', $this->orderStatus($id));
        $this->assertSame('paid', DB::table('orders')->where('id', $id)->value('payment_status')); // delivered → paid trigger port
        $this->assertSame(['ignored', 'terminal_state'], array_values(array_intersect_key($apply('cancelled'), array_flip(['result', 'reason']))));
        $this->assertSame(4, DB::table('courier_status_events')->where('order_id', $id)->count()); // duplicates are not stored

        // Admin undid the delivery (courier still had the parcel): a later "delivered" from the courier applies again.
        usleep(2000);
        DB::table('orders')->where('id', $id)->update(['status' => 'shipped']);
        DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'event_type' => 'delivery_undone', 'field' => 'status',
            'old_value' => 'delivered', 'new_value' => 'shipped', 'source' => 'admin', 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        usleep(2000);
        $this->assertSame('applied', $apply('delivered')['result']);
        $this->assertSame('delivered', $this->orderStatus($id));

        $p = $this->order('confirmed');
        $this->assertSame('transition_not_allowed', CourierStatus::applyWebhook($p, CourierStatus::classify('steadfast', 'partial_delivered'))['reason']);
        $snap = CourierDb::snapshot($p);
        DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $p, 'event_type' => 'status_change', 'field' => 'status']);
        $this->assertSame('stale', CourierDb::apply(CourierStatus::input($p, CourierStatus::classify('steadfast', 'in_transit'), 'webhook', $snap))['result']);
        $this->assertSame('lease_lost', CourierDb::apply(CourierStatus::input($p, CourierStatus::classify('steadfast', 'in_transit'), 'polling', CourierDb::snapshot($p), (string) Str::uuid()))['reason']);
    }

    public function test_sync_applies_courier_status_sends_sms_and_releases_leases(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'sms_config',
            'value' => json_encode(['api_key' => 'K', 'sender_id' => 'S', 'is_enabled' => true, 'language' => 'en'])]);
        $delivered = $this->order('shipped', ['tracking_code' => 'SF1']);
        $moving = $this->order('shipped', ['tracking_code' => 'SF2']);
        $retry = $this->order('shipped', ['tracking_code' => 'SF3']);
        $tries = 0;
        $this->replies = [
            'status_by_trackingcode/SF1' => Http::response(['delivery_status' => 'delivered']),
            'status_by_trackingcode/SF2' => Http::response(['delivery_status' => 'in_transit']),
            'status_by_trackingcode/SF3' => function () use (&$tries) {
                return ++$tries === 1 ? Http::response('busy', 503) : Http::response(['delivery_status' => 'cancelled']);
            },
            'bulksmsbd.net' => Http::response(['response_code' => 202]),
        ];
        $r = $this->postJson('/functions/v1/sync-courier-status', ['order_ids' => [$delivered, $moving, $retry, 'nope']])->assertOk();
        $this->assertSame([3, 2, 1, []], [$r->json('checked'), $r->json('updated'), $r->json('ignored'), $r->json('errors')]);
        $this->assertSame(['delivered', 'shipped', 'cancelled'], [$this->orderStatus($delivered), $this->orderStatus($moving), $this->orderStatus($retry)]);
        $this->assertSame(2, $tries); // one retry after 503
        $this->assertSame(0, DB::table('courier_sync_leases')->count());
        $this->assertSame(['order_delivered', 'order_cancelled'], DB::table('sms_logs')->orderBy('created_at')->pluck('type')->all());
        Http::assertSent(fn ($req) => str_contains($req->url(), 'status_by_trackingcode') && $req->hasHeader('Api-Key', 'SF-KEY'));
    }

    public function test_pathao_token_once_per_run_and_errors_reported(): void
    {
        $a = $this->order('shipped', ['courier_id' => $this->pathao, 'consignment_id' => 'PA1']);
        $b = $this->order('shipped', ['courier_id' => $this->pathao, 'consignment_id' => 'PA2']);
        $c = $this->order('shipped', ['tracking_code' => 'SFX']);
        $this->replies = [
            'issue-token' => Http::response(['access_token' => 'TOK']),
            'orders/PA1' => Http::response(['data' => ['order_status' => 'Delivered']]),
            'orders/PA2' => Http::response(['data' => ['order_status' => 'Pending']]),
            'status_by_trackingcode/SFX' => Http::response('nope', 401),
        ];
        $this->artisan('zabely:sync-courier-status')->assertSuccessful();
        $this->assertSame(['delivered', 'shipped', 'shipped'], [$this->orderStatus($a), $this->orderStatus($b), $this->orderStatus($c)]);
        $this->assertCount(1, Http::recorded(fn ($req) => str_contains($req->url(), 'issue-token')));
        Http::assertSent(fn ($req) => str_contains($req->url(), 'orders/PA1') && $req->hasHeader('Authorization', 'Bearer TOK'));
        $this->assertSame(0, DB::table('courier_sync_leases')->count());
    }

    public function test_return_signals_from_tracking_text(): void
    {
        $this->assertSame('expected', CourierReturn::signal('Consignment has been listed for reversed back.'));
        $this->assertSame('received', CourierReturn::signal('Parcel returned to the merchant'));
        $this->assertNull(CourierReturn::signal('Consignment has been received at SYLHET WAREHOUSE.'));
        $this->assertNull(CourierReturn::signal('received without listing at Dhaka hub'));
        $this->assertSame('received', CourierReturn::strongest(['listed for reversed back', 'Merchant has received the return']));

        $partial = $this->order('partial_delivered');
        $cancelled = $this->order('cancelled');
        DB::table('orders')->whereIn('id', [$partial, $cancelled])->update(['return_status' => 'none']);
        $this->replies = [
            "trackings_by_invoice/$partial" => Http::response(['tracking' => [['text' => 'Consignment has been received at SYLHET WAREHOUSE.'], ['text' => 'Consignment has been listed for reversed back.']]]),
            "trackings_by_invoice/$cancelled" => Http::response(['tracking' => [['text' => 'Consignment has been listed for reversed back.'], ['text' => 'Return list has been received by the merchant']]]),
        ];
        $r = $this->postJson('/functions/v1/sync-courier-status', ['order_ids' => [$partial, $cancelled]])->assertOk();
        $this->assertSame(['checked' => 2, 'expected' => 1, 'received' => 1, 'errors' => 0], $r->json('returns'));
        $this->assertSame(['partial_delivered', 'expected'], array_values((array) DB::table('orders')->where('id', $partial)->first(['status', 'return_status'])));
        // back at the merchant per the courier: Returned, but stock waits until staff receive the parcel
        $this->assertSame(['returned', 'expected'], array_values((array) DB::table('orders')->where('id', $cancelled)->first(['status', 'return_status'])));
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->assertSame(0, DB::table('return_inspections')->where('order_id', $cancelled)->count());
        $this->assertSame('duplicate', CourierDb::returnSignal($cancelled, 'received', 'polling', 'again')['result']);
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->assertTrue(DB::table('order_events')->where('order_id', $cancelled)->where('event_type', 'return_expected')->exists());
    }

    public function test_steadfast_webhook_auth_status_and_tracking_updates(): void
    {
        $id = $this->order('shipped', ['consignment_id' => '555', 'tracking_code' => 'SFW']);
        $hook = fn (array $body, array $headers = []) => $this->withHeaders($headers)->postJson('/functions/v1/courier-webhook', $body);

        $hook(['test' => true])->assertOk()->assertJson(['message' => 'Webhook endpoint reachable']);
        $hook(['notification_type' => 'delivery_status', 'consignment_id' => 555, 'status' => 'delivered'], ['Authorization' => 'Bearer SF-KEY'])
            ->assertStatus(401)->assertExactJson(['error' => 'Invalid signature']);
        $log = DB::table('webhook_logs')->first();
        $this->assertSame(['unknown', 'Invalid webhook signature'], [$log->source, $log->error_message]);
        $this->assertEquals(['authentication_outcome' => 'failed', 'auth_hint' => 'token_is_api_key'], json_decode($log->payload, true));
        $this->assertStringNotContainsString('SF-KEY', json_encode(DB::table('webhook_logs')->get()));

        $ok = ['Authorization' => 'Bearer SF-SECRET'];
        $hook(['notification_type' => 'delivery_status', 'consignment_id' => 555, 'status' => 'delivered'], $ok)->assertOk()
            ->assertJson(['success' => true, 'order_id' => $id, 'previous_status' => 'shipped', 'new_status' => 'delivered', 'status_result' => 'applied']);
        $this->assertSame('delivered', $this->orderStatus($id));
        $this->assertSame(['steadfast', 'success', 'delivered', 'delivered'],
            array_values((array) DB::table('webhook_logs')->orderByDesc('created_at')->first(['source', 'processing_result', 'status_received', 'status_mapped'])));
        $hook(['consignment_id' => 555, 'status' => 'delivered'], $ok)->assertOk()->assertJson(['status_result' => 'duplicate']);
        // The delivery message carries the charge Steadfast took and the cash collected; kept for profit.
        $hook(['notification_type' => 'delivery_status', 'consignment_id' => 555, 'status' => 'delivered', 'delivery_charge' => 175.0, 'cod_amount' => 2999], $ok)->assertOk();
        $this->assertSame(['175.00', '2999.00', 'webhook'], array_values((array) DB::table('orders')->where('id', $id)->first(['courier_charge', 'cod_collected', 'courier_charge_source'])));
        $this->assertNotNull(DB::table('orders')->where('id', $id)->value('delivered_at'));
        // The charge is known as soon as the parcel is entered (pending), before delivery.
        $early = $this->order('shipped', ['consignment_id' => '556']);
        $hook(['notification_type' => 'delivery_status', 'consignment_id' => 556, 'status' => 'pending', 'delivery_charge' => 195, 'cod_amount' => 2999], $ok)->assertOk();
        $this->assertSame(['shipped', '195.00', 'webhook'], array_values((array) DB::table('orders')->where('id', $early)->first(['status', 'courier_charge', 'courier_charge_source'])));
        $this->assertEquals(195, json_decode(DB::table('webhook_logs')->where('order_id', $early)->value('payload'), true)['delivery_charge']);
        // A payment statement wins over later messages.
        DB::table('orders')->where('id', $id)->update(['courier_charge_source' => 'statement', 'courier_charge' => 160]);
        $hook(['notification_type' => 'delivery_status', 'consignment_id' => 555, 'status' => 'delivered', 'delivery_charge' => 175.0], $ok)->assertOk();
        $this->assertSame('160.00', (string) DB::table('orders')->where('id', $id)->value('courier_charge'));

        $hook(['consignment_id' => 999, 'status' => 'delivered'], $ok)->assertOk()->assertJson(['message' => 'Order not found, webhook acknowledged']);

        // tracking_update: stored once, never changes the status; a return-list message marks the return expected.
        $p = $this->order('partial_delivered', ['consignment_id' => '777']);
        $msg = ['notification_type' => 'tracking_update', 'consignment_id' => 777, 'tracking_message' => "Consignment has been listed for reversed back.\u{0007}", 'updated_at' => '2026-11-30 10:00'];
        $this->withHeaders(['X-Api-Key' => 'SF-SECRET'])->postJson('/functions/v1/courier-webhook', $msg)->assertOk()->assertExactJson(['status' => 'success', 'message' => 'Tracking update received']);
        $this->postJson('/functions/v1/courier-webhook?token=SF-SECRET', $msg)->assertOk();
        $this->assertSame(1, DB::table('courier_tracking_messages')->where('order_id', $p)->count());
        $this->assertSame('Consignment has been listed for reversed back.', DB::table('courier_tracking_messages')->value('message'));
        $this->assertSame(['partial_delivered', 'expected'], array_values((array) DB::table('orders')->where('id', $p)->first(['status', 'return_status'])));

        $this->call('POST', '/functions/v1/courier-webhook', [], [], [], ['CONTENT_TYPE' => 'application/json'], '{bad')->assertStatus(400);
        $this->getJson('/functions/v1/courier-webhook')->assertStatus(405);
    }

    private function hook(string $path, array $body, array $headers = [])
    {
        return $this->flushHeaders()->withHeaders($headers)->postJson("/functions/v1/courier-webhook/$path", $body);
    }

    public function test_pathao_webhook_events_move_the_order(): void
    {
        $id = $this->order('confirmed', ['courier_id' => $this->pathao, 'consignment_id' => 'DL1']);
        $head = ['X-PATHAO-Signature' => 'pathao-shared'];
        $this->hook('pathao', ['event' => 'order.delivered', 'consignment_id' => 'DL1'], $head)->assertStatus(401);
        $this->hook('pathao/wrong', ['event' => 'order.delivered', 'consignment_id' => 'DL1'], $head)->assertStatus(401);
        // Pathao wants its own fixed integration secret back, not the merchant's Secret.
        $this->hook('pathao/PATHAOTOKEN', ['event' => 'webhook_integration'], $head)->assertStatus(202)
            ->assertHeader('X-Pathao-Merchant-Webhook-Integration-Secret', 'f3992ecc-59da-4cbe-a049-a13da2018d51');
        DB::table('couriers')->where('id', $this->pathao)->update(['settings' => json_encode(['webhook_secret' => 'pathao-shared'])]);
        $this->hook('pathao', ['event' => 'webhook_integration'], $head)->assertStatus(202);

        $this->hook('pathao/PATHAOTOKEN', ['event' => 'order.picked', 'consignment_id' => 'DL1'], $head)->assertStatus(202)->assertJson(['new_status' => 'shipped']);
        $this->hook('pathao/PATHAOTOKEN', ['event' => 'order.delivered', 'consignment_id' => 'DL1', 'collected_amount' => 1060], $head)
            ->assertStatus(202)->assertJson(['new_status' => 'delivered']);
        $this->assertSame('delivered', $this->orderStatus($id));
        $this->assertSame('1060.00', (string) DB::table('orders')->where('id', $id)->value('cod_collected'));
        $this->assertSame('Delivered', DB::table('webhook_logs')->orderByDesc('created_at')->value('status_received'));
        $this->assertStringNotContainsString('PATHAOTOKEN', json_encode(DB::table('webhook_logs')->get()));
    }

    public function test_redx_carrybee_and_paperfly_webhooks(): void
    {
        $ids = [];
        foreach (['redx', 'carrybee', 'paperfly'] as $code) {
            $cid = (string) Str::uuid();
            DB::table('couriers')->insert(['id' => $cid, 'name' => $code, 'code' => $code, 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1, 'webhook_token' => "TOK$code"]);
            $ids[$code] = $this->order('shipped', ['courier_id' => $cid, 'consignment_id' => strtoupper($code).'1']);
        }

        $this->hook('redx/TOKredx', ['tracking_number' => 'REDX1', 'status' => 'agent-returning'])->assertOk()->assertJson(['status_result' => 'ignored']);
        $this->hook('redx/TOKredx', ['tracking_number' => 'REDX1', 'status' => 'delivered'])->assertOk()->assertJson(['new_status' => 'delivered']);

        // Carrybee: the handshake is echoed; a return the courier reports waits for our receipt before restocking.
        $head = ['X-CB-Webhook-Integration-Header' => 'cb-secret'];
        $this->hook('carrybee/TOKcarrybee', ['type' => 'handshake'], $head)->assertStatus(202)->assertHeader('X-CB-Webhook-Integration-Header', 'cb-secret');
        $this->hook('carrybee/TOKcarrybee', ['event' => 'order.returned-to-merchant', 'consignment_id' => 'CARRYBEE1'], $head)->assertStatus(202);
        $this->assertSame(['returned', 'expected'], array_values((array) DB::table('orders')->where('id', $ids['carrybee'])->first(['status', 'return_status'])));
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));

        // Paperfly: the order is found by our reference when the courier's number differs.
        $this->hook('paperfly/TOKpaperfly', ['event' => 'parcel.delivered', 'data' => ['order_number' => 'other', 'merchant_order_reference' => $ids['paperfly']]])
            ->assertOk()->assertJson(['new_status' => 'delivered']);
    }

    public function test_polling_covers_the_new_couriers(): void
    {
        $ids = [];
        foreach (['carrybee' => ['client_context' => 'c'], 'redx' => [], 'paperfly' => ['paperfly_key' => 'p', 'store_name' => 's'], 'ecourier' => ['user_id' => 'u']] as $code => $settings) {
            $cid = (string) Str::uuid();
            DB::table('couriers')->insert(['id' => $cid, 'name' => $code, 'code' => $code, 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1, 'settings' => json_encode($settings)]);
            $ids[$code] = $this->order('shipped', ['courier_id' => $cid, 'consignment_id' => strtoupper($code).'9']);
        }
        $this->replies = [
            'orders/CARRYBEE9/details' => Http::response(['data' => ['transfer_status' => 'delivered']]),
            'parcel/info/REDX9' => Http::response(['parcel' => ['status' => 'delivered']]),
            'API-Order-Tracking' => Http::response(['success' => ['trackingStatus' => [['Pick' => 'Y', 'Delivered' => 'Y']]]]),
            'api/track' => Http::response(['query_data' => [['status' => [['Picked Up', '', '2026-12-01 10:00:00'], ['Delivered', '', '2026-12-02 10:00:00']]]]]),
        ];
        $this->postJson('/functions/v1/sync-courier-status', ['order_ids' => array_values($ids)])->assertOk()->assertJson(['updated' => 4, 'errors' => []]);
        foreach ($ids as $id) {
            $this->assertSame('delivered', $this->orderStatus($id));
        }
    }
}
