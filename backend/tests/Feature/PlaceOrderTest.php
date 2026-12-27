<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /functions/v1/place-order + place_storefront_order, against the rules of the Postgres original. */
class PlaceOrderTest extends TestCase
{
    use RefreshDatabase;

    private string $rack;

    private string $rackVariant;

    private string $mug;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->rack = (string) Str::uuid();
        $this->rackVariant = (string) Str::uuid();
        $this->mug = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->rack, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 3499, 'cost_price' => 2100]);
        DB::table('product_variants')->insert(['id' => $this->rackVariant, 'product_id' => $this->rack, 'stock' => 5]);
        DB::table('products')->insert(['id' => $this->mug, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 250.50, 'cost_price' => 100]);
    }

    private function body(array $over = []): array
    {
        return array_merge([
            'request_id' => (string) Str::uuid(),
            'name' => '  Sebol Ahmed ',
            'phone' => '01722-442364',
            'address' => 'House 12, Road 5, Dhanmondi, Dhaka',
            'notes' => null,
            'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $this->rack, 'quantity' => 2, 'size' => null, 'color' => null]],
            'device_id' => 'dev-1',
            'requires_advance_payment' => false,
            'advance_payment_amount' => 0,
            'risk_score' => 10,
            'is_flagged' => false,
        ], $over);
    }

    private function place(array $body)
    {
        $this->app['auth']->forgetGuards();

        $r = $this->call('POST', '/functions/v1/place-order', [], [], [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_APIKEY' => 'pk', 'REMOTE_ADDR' => '203.0.113.9'], json_encode($body));
        if ($r->status() === 500 && is_file($log = storage_path('logs/laravel.log'))) {
            fwrite(STDERR, "\n--- laravel.log ---\n".substr((string) file_get_contents($log), -1500)."\n");
        }

        return $r;
    }

    public function test_new_order_prices_stock_customer_items_and_timeline(): void
    {
        $r = $this->place($this->body(['items' => [
            ['product_id' => $this->rack, 'quantity' => 2, 'size' => 'L', 'color' => null],
            ['product_id' => $this->mug, 'quantity' => 1, 'size' => null, 'color' => null],
        ]]));
        $r->assertOk();
        $j = $r->json();
        $this->assertTrue($j['success']);
        $this->assertFalse($j['idempotent']);
        $this->assertSame('8801722442364', $j['formattedPhone']);
        $this->assertSame(7248.5, $j['subtotal']);          // 2 × 3499 + 250.50
        $this->assertSame(80, $j['shippingCost']);           // default inside Dhaka
        $this->assertSame(7328.5, $j['total']);
        $this->assertFalse($j['metaServerOrderPlaced']);
        $this->assertMatchesRegularExpression('/^\d{2,}$/', $j['orderNumber']);

        $order = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame('Sebol Ahmed', $order->customer_name);
        $this->assertSame('8801722442364', $order->customer_phone);
        $this->assertSame('pending', $order->status);
        $this->assertSame('not_required', $order->advance_payment_status);
        $this->assertSame('203.0.113.9', $order->ip_address);
        $this->assertSame('organic', $order->fb_source);
        $this->assertSame('7328.50', $order->total);

        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->rackVariant)->value('stock'));
        $items = DB::table('order_items')->where('order_id', $j['orderId'])->orderBy('product_name', 'desc')->get();
        $this->assertCount(2, $items);
        $this->assertSame(['Rack', 'L', null, 2, '6998.00', '2100.00'], [$items[0]->product_name, $items[0]->size, $items[0]->color, (int) $items[0]->quantity, $items[0]->total, $items[0]->cost_price]);
        $this->assertSame('', $items[1]->size); // empty size is '' like Postgres, color stays NULL

        $customer = DB::table('customers')->where('id', $j['customerId'])->first();
        $this->assertSame(['Sebol Ahmed', '8801722442364', 1], [$customer->name, $customer->phone, (int) $customer->total_orders]);
        $this->assertTrue(DB::table('order_events')->where('order_id', $j['orderId'])->exists());
        $this->assertGreaterThan(1, (int) DB::table('storefront_revision')->value('rev')); // stock change bumps the storefront
    }

    public function test_same_request_twice_is_one_order(): void
    {
        $body = $this->body();
        $first = $this->place($body)->json();
        $again = $this->place($body)->assertOk()->json();
        $this->assertTrue($again['idempotent']);
        $this->assertSame($first['orderId'], $again['orderId']);
        $this->assertNull($again['formattedPhone']);
        $this->assertSame($first['total'], $again['total']);
        $this->assertSame(1, DB::table('orders')->count());
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->rackVariant)->value('stock'));
    }

    public function test_validation_errors_match_the_edge_function(): void
    {
        $r = $this->place($this->body(['request_id' => 'x', 'name' => ' a ', 'phone' => '123', 'shipping_zone' => 'mars',
            'items' => [['product_id' => 'nope', 'quantity' => 0]], 'is_flagged' => 'no', 'risk_score' => 1.5]));
        $r->assertStatus(400)->assertJsonPath('message', 'Invalid checkout information');
        $d = $r->json('details');
        $this->assertSame(['Invalid id'], $d['request_id']);
        $this->assertSame(['Must be at least 2 characters'], $d['name']);
        $this->assertSame(['Invalid mobile number'], $d['phone']);
        $this->assertSame(['Invalid delivery area'], $d['shipping_zone']);
        $this->assertSame(['Invalid product', 'Invalid quantity'], $d['items']);
        $this->assertSame(['Expected boolean'], $d['is_flagged']);
        $this->assertSame(['Invalid risk score'], $d['risk_score']);
        $this->place([])->assertStatus(400);
        $this->call('POST', '/functions/v1/place-order', [], [], [], ['CONTENT_TYPE' => 'application/json'], '{bad')
            ->assertStatus(400)->assertJsonPath('message', 'Invalid checkout information');
        $this->get('/functions/v1/place-order')->assertStatus(405);
        $this->assertSame(0, DB::table('orders')->count());
    }

    public function test_not_enough_stock_rolls_everything_back(): void
    {
        $r = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 6, 'size' => null, 'color' => null]]]));
        $r->assertStatus(409)->assertJson(['success' => false, 'error_code' => 'OUT_OF_STOCK', 'message' => 'Insufficient stock for Rack']);
        $this->assertSame(0, DB::table('orders')->count());
        $this->assertSame(0, DB::table('customers')->count());
        $this->assertSame(0, DB::table('order_items')->count());
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->rackVariant)->value('stock'));
    }

    public function test_inactive_or_unknown_product_is_unavailable(): void
    {
        DB::table('products')->where('id', $this->mug)->update(['is_active' => 0]);
        $this->place($this->body(['items' => [['product_id' => $this->mug, 'quantity' => 1]]]))
            ->assertStatus(409)->assertJson(['error_code' => 'OUT_OF_STOCK', 'message' => 'A cart product is unavailable']);
        $this->place($this->body(['phone' => '01812345678']))->assertOk(); // the request id was not used up
    }

    public function test_blocked_phone_device_ip_and_customer(): void
    {
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801722442364']);
        $this->place($this->body())->assertStatus(403)->assertJson(['success' => false, 'error_code' => 'CUSTOMER_BLOCKED']);
        DB::table('blocked_entries')->delete();
        // A blocked IP (shared by many mobile users) only marks the order as suspicious
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'ip', 'value' => '203.0.113.9']);
        $this->place($this->body())->assertOk();
        $o = DB::table('orders')->first(['is_flagged', 'risk_score', 'admin_notes']);
        $this->assertSame([1, 80], [(int) $o->is_flagged, (int) $o->risk_score]);
        $this->assertStringContainsString('IP', (string) $o->admin_notes);
        DB::table('order_items')->delete();
        DB::table('orders')->delete();
        DB::table('blocked_entries')->delete();
        DB::table('customers')->insert(['id' => (string) Str::uuid(), 'name' => 'X', 'phone' => '8801722442364', 'is_blocked' => 1]);
        $this->place($this->body(['request_id' => (string) Str::uuid()]))->assertStatus(403)->assertJsonPath('message', 'This customer is blocked.');
        $this->assertSame(0, DB::table('orders')->count());
    }

    public function test_order_limit_default_one_per_day_by_phone_or_device(): void
    {
        $this->place($this->body())->assertOk();
        $r = $this->place($this->body(['device_id' => 'other']));
        $r->assertStatus(429)->assertJson(['success' => false, 'error_code' => 'ORDER_COOLDOWN', 'time_window_hours' => 24, 'max_orders' => 1]);
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?\+00:00$/', $r->json('earliest_retry_at'));
        $this->place($this->body(['phone' => '01812345678']))->assertStatus(429); // same device
        $this->assertSame(2, DB::table('order_limit_notifications')->where('is_sent', 0)->count());

        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'order_limit_config',
            'value' => json_encode(['is_enabled' => false])]);
        $this->place($this->body(['device_id' => 'other']))->assertOk();
    }

    public function test_cancelled_orders_do_not_count_towards_the_limit(): void
    {
        $id = $this->place($this->body())->json('orderId');
        DB::table('orders')->where('id', $id)->update(['status' => 'cancelled']);
        $this->place($this->body())->assertOk();
    }

    public function test_shipping_rates_and_free_shipping(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'shipping_rates',
            'value' => json_encode(['inside_dhaka' => 70, 'outside_dhaka' => 130])]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'order_limit_config',
            'value' => json_encode(['is_enabled' => false])]);
        $this->assertSame(130, $this->place($this->body(['shipping_zone' => 'outside_dhaka']))->json('shippingCost'));
        DB::table('products')->update(['free_shipping' => 1]);
        $j = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 1], ['product_id' => $this->mug, 'quantity' => 1]]]))->json();
        $this->assertSame(0, $j['shippingCost']);
        DB::table('products')->where('id', $this->mug)->update(['free_shipping' => 0]);
        $this->assertSame(70, $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 1], ['product_id' => $this->mug, 'quantity' => 1]]]))->json('shippingCost'));

        // Free delivery switched off in settings: every product pays the zone rate.
        DB::table('products')->update(['free_shipping' => 1]);
        DB::table('site_settings')->where('key', 'shipping_rates')->update(['value' => json_encode(['inside_dhaka' => 70, 'outside_dhaka' => 130, 'free_delivery_enabled' => false])]);
        $this->assertSame(70, $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 1]]]))->json('shippingCost'));
    }

    public function test_advance_payment_is_capped_and_flags_the_order(): void
    {
        $j = $this->place($this->body(['requires_advance_payment' => true, 'advance_payment_amount' => 999999]))->json();
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame(1, (int) $o->is_flagged);
        $this->assertSame('pending', $o->advance_payment_status);
        $this->assertSame('7078.00', $o->advance_payment_amount); // capped at the total (6998 + 80)
    }

    public function test_colour_picks_the_matching_variant_case_insensitively(): void
    {
        $red = (string) Str::uuid();
        DB::table('colors')->insert(['id' => $red, 'name' => 'Red']);
        $redVariant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $redVariant, 'product_id' => $this->rack, 'color_id' => $red, 'stock' => 3]);
        $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 2, 'color' => 'red']]]))->assertOk();
        $this->assertSame(1, (int) DB::table('product_variants')->where('id', $redVariant)->value('stock'));
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->rackVariant)->value('stock'));
    }

    public function test_facebook_click_ids_from_meta_context(): void
    {
        $fbp = 'fb.1.'.(int) (microtime(true) * 1000 - 1000).'.123456';
        $j = $this->place($this->body(['meta_context' => ['fbp' => $fbp, 'fbclid' => 'AbC_1', 'fbc' => 'fb.1.9999999999999.x']]))->json();
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame([$fbp, null, 'AbC_1', 'facebook'], [$o->fbp, $o->fbc, $o->fb_click_id, $o->fb_source]); // future fbc refused
    }

    public function test_preflight_is_cached_and_unknown_functions_are_404(): void
    {
        $this->call('OPTIONS', '/functions/v1/place-order')->assertOk()->assertHeader('Access-Control-Max-Age', '7200');
        $this->postJson('/functions/v1/not-a-function')->assertStatus(404);
    }

    public function test_pack_sizes_have_their_own_price_and_stock(): void
    {
        $kg = (string) Str::uuid();
        $half = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $kg, 'name' => '1 kg'], ['id' => $half, 'name' => '500 g']]);
        $kgVariant = (string) Str::uuid();
        $halfVariant = (string) Str::uuid();
        DB::table('product_variants')->where('id', $this->rackVariant)->delete();
        DB::table('product_variants')->insert([
            ['id' => $kgVariant, 'product_id' => $this->rack, 'size_id' => $kg, 'stock' => 10, 'price' => '900.00', 'weight_g' => 1000],
            ['id' => $halfVariant, 'product_id' => $this->rack, 'size_id' => $half, 'stock' => 4, 'price' => '480.00', 'weight_g' => 500],
        ]);
        // A "buy more" tier on the product must not touch a pack that has its own price.
        DB::table('products')->where('id', $this->rack)->update(['quantity_tiers' => json_encode([['qty' => 2, 'price' => 100]])]);

        $j = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 2, 'size' => '500 g']]]))->assertOk()->json();

        $this->assertSame(960, $j['subtotal']);
        $this->assertSame(2, (int) DB::table('product_variants')->where('id', $halfVariant)->value('stock'));
        $this->assertSame(10, (int) DB::table('product_variants')->where('id', $kgVariant)->value('stock'));
        $item = DB::table('order_items')->where('order_id', $j['orderId'])->first();
        $this->assertSame('480.00', $item->product_price);
        $this->assertSame('500 g', $item->size);
    }

    public function test_pack_without_enough_stock_is_refused_even_when_another_pack_has_plenty(): void
    {
        $kg = (string) Str::uuid();
        $half = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $kg, 'name' => '1 kg'], ['id' => $half, 'name' => '500 g']]);
        DB::table('product_variants')->where('id', $this->rackVariant)->delete();
        DB::table('product_variants')->insert([
            ['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'size_id' => $kg, 'stock' => 10],
            ['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'size_id' => $half, 'stock' => 1],
        ]);

        $r = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 2, 'size' => '500 g']]]));

        $r->assertStatus(409)->assertJson(["error_code" => "OUT_OF_STOCK"]);
        $this->assertSame(0, DB::table('orders')->count());
    }

    public function test_placeholder_default_size_is_treated_as_no_size(): void
    {
        $kg = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $kg, 'name' => '1 kg']]);
        DB::table('product_variants')->where('id', $this->rackVariant)->delete();
        $variant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $variant, 'product_id' => $this->rack, 'size_id' => $kg, 'stock' => 5, 'price' => '900.00']);

        // The quick-add dialog sends "Default" when no size was picked.
        $j = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => 'Default']]]))->assertOk()->json();

        // No real size was named, so the product's price applies and the stock still comes off a variant.
        $this->assertSame(3499, $j['subtotal']);
        $this->assertSame(4, (int) DB::table('product_variants')->where('id', $variant)->value('stock'));
    }

    public function test_a_line_with_no_size_is_not_charged_one_packs_price(): void
    {
        $kg = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $kg, 'name' => '1 kg']]);
        DB::table('product_variants')->where('id', $this->rackVariant)->delete();
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'size_id' => $kg, 'stock' => 5, 'price' => '900.00']);

        // A landing page or old cart sends no size: the product's own price applies.
        $j = $this->place($this->body())->assertOk()->json();

        $this->assertSame(6998, $j['subtotal']);
    }

    public function test_a_variant_without_its_own_price_uses_the_product_price(): void
    {
        $j = $this->place($this->body())->assertOk()->json(); // the plain variant, no price column set
        $this->assertSame(6998, $j['subtotal']);
    }

    public function test_quantity_offer_sets_the_unit_price(): void
    {
        DB::table('products')->where('id', $this->rack)->update(['quantity_tiers' => json_encode([['qty' => 2, 'price' => 3299], ['qty' => 3, 'price' => 3199], ['qty' => 4, 'price' => 3600]])]);
        $j = $this->place($this->body())->assertOk()->json(); // 2 racks
        $this->assertSame(6598, $j['subtotal']);
        $item = DB::table('order_items')->where('order_id', $j['orderId'])->first();
        $this->assertSame('3299.00', $item->product_price);
        $this->assertSame('6598.00', $item->total);

        // One rack: normal price; a "tier" above the normal price is ignored.
        $j = $this->place($this->body(['phone' => '01722-442366', 'device_id' => 'dev-2', 'items' => [['product_id' => $this->rack, 'quantity' => 1]]]))->assertOk()->json();
        $this->assertSame(3499, $j['subtotal']);
        $this->assertSame(3199 * 3, \App\Support\Orders\QuantityPricing::unitPaisa(349900, '[{"qty":2,"price":3299},{"qty":3,"price":3199},{"qty":4,"price":3600}]', 4) / 100 * 3);
    }

    public function test_buyer_adds_a_suggested_product_to_the_order_just_placed(): void
    {
        DB::table('products')->where('id', $this->rack)->update(['cross_sell_ids' => json_encode([$this->mug])]);
        $j = $this->place($this->body(['items' => [['product_id' => $this->rack, 'quantity' => 1]]]))->assertOk()->json();
        $ship = (float) DB::table('orders')->where('id', $j['orderId'])->value('shipping_cost');

        $r = $this->postJson('/rest/v1/rpc/public_add_to_recent_order', ['_order_id' => $j['orderId'], '_product_id' => $this->mug, '_quantity' => 1], ['apikey' => 'pk'])->assertOk()->json();
        $this->assertEquals(3499 + 250.50, $r['subtotal']);
        $this->assertEquals(3499 + 250.50 + $ship, $r['total']); // same delivery, no extra charge
        $this->assertSame(2, DB::table('order_items')->where('order_id', $j['orderId'])->count());

        // Twice, a product not suggested, or an order that is no longer new: refused.
        $this->postJson('/rest/v1/rpc/public_add_to_recent_order', ['_order_id' => $j['orderId'], '_product_id' => $this->mug], ['apikey' => 'pk'])->assertStatus(400);
        $other = (string) Str::uuid();
        DB::table('products')->insert(['id' => $other, 'name_en' => 'Other', 'slug' => 'other', 'price' => 10]);
        $this->postJson('/rest/v1/rpc/public_add_to_recent_order', ['_order_id' => $j['orderId'], '_product_id' => $other], ['apikey' => 'pk'])->assertStatus(400);
        DB::table('products')->where('id', $this->rack)->update(['cross_sell_ids' => json_encode([$this->mug, $other])]);
        DB::table('orders')->where('id', $j['orderId'])->update(['created_at' => now('UTC')->subMinutes(31)->format('Y-m-d H:i:s.u')]);
        $this->postJson('/rest/v1/rpc/public_add_to_recent_order', ['_order_id' => $j['orderId'], '_product_id' => $other], ['apikey' => 'pk'])->assertStatus(400);
    }

    public function test_coupon_from_the_ad_link_takes_money_off_once_per_use(): void
    {
        DB::table('coupons')->insert(['id' => (string) Str::uuid(), 'code' => 'EID10', 'discount_type' => 'percent', 'value' => 10,
            'max_discount' => 500, 'usage_limit' => 1, 'used_count' => 0, 'is_active' => 1]);
        $q = $this->postJson('/rest/v1/rpc/public_coupon_quote', ['_code' => 'eid10', '_subtotal' => 3499], ['apikey' => 'pk'])->assertOk()->json();
        $this->assertTrue($q['valid']);
        $this->assertEquals(349, $q['discount']); // 10%, whole taka

        $j = $this->place($this->body(['coupon_code' => 'eid10']))->assertOk()->json(); // 2 racks = 6998
        $this->assertSame(500, $j['discount']); // capped by max_discount
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame('500.00', $o->discount_amount);
        $this->assertSame('Coupon EID10', $o->discount_note);
        $this->assertSame(number_format(6998 + (float) $o->shipping_cost - 500, 2, '.', ''), $o->total);
        $this->assertSame(1, (int) DB::table('coupons')->value('used_count'));

        // Used up: the order still goes through, without a discount.
        $j = $this->place($this->body(['coupon_code' => 'EID10', 'phone' => '01722-442367', 'device_id' => 'dev-3']))->assertOk()->json();
        $this->assertSame(0, $j['discount']);
        $this->assertNull(DB::table('orders')->where('id', $j['orderId'])->value('discount_amount'));
        $this->assertFalse($this->postJson('/rest/v1/rpc/public_coupon_quote', ['_code' => 'EID10', '_subtotal' => 3499], ['apikey' => 'pk'])->json('valid'));
    }

    public function test_purchase_goes_at_placement_only_when_manual_control_is_off(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['events_received' => 1]), '*' => Http::response([])]);
        $config = ['pixel_id' => '123456789', 'server_capi_enabled' => true, 'browser_pixel_enabled' => true];
        $set = fn (array $c) => DB::table('site_settings')->updateOrInsert(['key' => 'meta_tracking_config'], ['id' => (string) Str::uuid(), 'value' => json_encode($c)]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_secrets', 'value' => json_encode(['capi_access_token' => str_repeat('a', 50)])]);
        $names = fn () => DB::table('meta_event_log')->pluck('event_name')->all();

        // Setting absent: the manual rule, nothing at placement.
        $set($config);
        $this->assertFalse($this->place($this->body())->json('metaPurchase'));
        $this->assertSame(0, DB::table('fb_purchase_events')->count());

        $set($config + ['purchase_on_confirm' => false]);
        $res = $this->place($this->body(['phone' => '01811111111', 'device_id' => 'dev-2']))->assertOk();
        $this->assertTrue($res->json('metaPurchase'));
        \App\Support\Background::drain();
        $id = $res->json('orderId');
        $this->assertSame(["purchase_$id", 'sent'], array_values((array) DB::table('fb_purchase_events')->where('order_id', $id)->first(['event_id', 'status'])));

        // Confirming sends OrderConfirmed once, never a second Purchase.
        DB::table('orders')->where('id', $id)->update(['status' => 'confirmed']);
        $this->assertSame('already_sent', \App\Functions\FbPurchaseEvent::deliver($id)[1]['status']);
        \App\Functions\FbPurchaseEvent::deliver($id);
        $this->assertSame(1, count(array_keys($names(), 'Purchase', true)));
        $this->assertSame(1, count(array_keys($names(), 'OrderConfirmed', true)));
    }

    public function test_repeat_phone_waits_for_confirmation(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config',
            'value' => json_encode(['pixel_id' => '123456789', 'browser_pixel_enabled' => true, 'purchase_on_confirm' => false])]);
        DB::table('customers')->insert(['id' => $cust = (string) Str::uuid(), 'name' => 'S', 'phone' => '01900000000']);
        $make = function (string $status) use ($cust) {
            DB::table('orders')->insert(['id' => $id = (string) Str::uuid(), 'customer_id' => $cust, 'customer_name' => 'S',
                'customer_phone' => '01900000000', 'customer_address' => 'x', 'status' => $status, 'created_at' => now('UTC')->format('Y-m-d H:i:s')]);

            return $id;
        };
        $this->assertTrue(\App\Support\Meta\InstantPurchase::mark($make('pending')));
        $this->assertFalse(\App\Support\Meta\InstantPurchase::mark($make('pending')));
    }

    private function coupon(array $over): string
    {
        $id = (string) Str::uuid();
        DB::table('coupons')->insert(array_merge(['id' => $id, 'code' => 'NEW10', 'discount_type' => 'fixed', 'value' => 100, 'used_count' => 0, 'is_active' => 1], $over));

        return $id;
    }

    private function quote(string $code, ?string $phone = null)
    {
        return $this->postJson('/rest/v1/rpc/public_coupon_quote', ['_code' => $code, '_subtotal' => 3499, '_phone' => $phone], ['apikey' => 'pk'])->assertOk()->json();
    }

    public function test_first_order_coupon_needs_a_phone_and_only_works_for_a_new_customer(): void
    {
        $id = $this->coupon(['first_order_only' => 1]);
        $q = $this->quote('NEW10');
        $this->assertFalse($q['valid']);
        $this->assertTrue($q['needs_phone']);
        $this->assertTrue($this->quote('NEW10', '01733-000111')['valid']);

        $j = $this->place($this->body(['coupon_code' => 'NEW10', 'phone' => '01733-000111', 'device_id' => 'dev-n1']))->assertOk()->json();
        $this->assertSame(100, $j['discount']);
        $this->assertSame(1, DB::table('coupon_uses')->where('coupon_id', $id)->where('phone', '8801733000111')->count());

        // The same phone has an order now: no longer a first order.
        $q = $this->quote('NEW10', '+8801733000111');
        $this->assertFalse($q['valid']);
        $this->assertTrue($q['customer_rule']);
        // A different phone is still new.
        $this->assertTrue($this->quote('NEW10', '01733000222')['valid']);
    }

    public function test_per_customer_limit_counts_each_phone_separately(): void
    {
        $this->coupon(['per_customer_limit' => 2, 'code' => 'TWICE']);
        $id = (string) DB::table('coupons')->where('code', 'TWICE')->value('id');
        $j = $this->place($this->body(['coupon_code' => 'TWICE', 'device_id' => 'd1']))->assertOk()->json();
        $this->assertSame(100, $j['discount']);
        $this->assertTrue($this->quote('TWICE', '01722442364')['valid']); // 1 of 2 used
        DB::table('coupon_uses')->insert(['id' => (string) Str::uuid(), 'coupon_id' => $id, 'order_id' => (string) Str::uuid(), 'phone' => '8801722442364']);
        $this->assertFalse($this->quote('TWICE', '01722442364')['valid']); // 2 of 2 used
        $this->assertTrue($this->quote('TWICE', '01722442999')['valid']); // another customer
    }

    public function test_personal_coupon_works_only_for_its_phone(): void
    {
        $this->coupon(['customer_phone' => '8801811000222', 'code' => 'MINE']);
        $this->assertFalse($this->quote('MINE', '01811000333')['valid']);
        $this->assertTrue($this->quote('MINE', '01811-000222')['valid']);
        $j = $this->place($this->body(['coupon_code' => 'MINE', 'phone' => '01811000333', 'device_id' => 'p1']))->assertOk()->json();
        $this->assertSame(0, $j['discount']);
        $j = $this->place($this->body(['coupon_code' => 'MINE', 'phone' => '01811000222', 'device_id' => 'p2']))->assertOk()->json();
        $this->assertSame(100, $j['discount']);
    }
}
