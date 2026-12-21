<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RpcAndTriggersTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;

    private string $prod;

    private string $variant;

    private ?string $staffId = null;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->cust = (string) Str::uuid();
        $this->prod = (string) Str::uuid();
        $this->variant = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'Sebol', 'phone' => '01722442364']);
        DB::table('products')->insert(['id' => $this->prod, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 3499, 'cost_price' => 2100]);
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $this->prod, 'stock' => 10]);
    }

    private function staff(string $role = 'staff'): array
    {
        $this->staffId = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $this->staffId, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->staffId, 'role' => $role]);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function anon(): array
    {
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        return ['apikey' => 'pk'];
    }

    private function order(array $o = []): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'customer_id' => $this->cust, 'customer_name' => 'Sebol',
            'customer_phone' => '01722442364', 'customer_address' => 'Sylhet', 'status' => 'pending'], $o));

        return $id;
    }

    private function rpc(string $fn, array $args, array $headers)
    {
        return $this->postJson("/rest/v1/rpc/$fn", $args, $headers);
    }

    // ---------------- triggers ----------------

    public function test_new_order_gets_next_number_and_a_created_event(): void
    {
        $h = $this->staff() + ['Prefer' => 'return=representation'];
        $row = ['customer_id' => $this->cust, 'customer_name' => 'A', 'customer_phone' => '01811111111', 'customer_address' => 'Dhaka'];
        $first = $this->postJson('/rest/v1/orders?select=id,order_number', $row, $h)->assertStatus(201)->json(0);
        $this->assertSame('01', $first['order_number']);
        DB::table('orders')->where('id', $first['id'])->update(['order_number' => '197']);
        $this->assertSame('198', $this->postJson('/rest/v1/orders?select=order_number', $row, $h)->json('0.order_number'));
        $this->assertSame(['created', 'pending', 'storefront'],
            array_values((array) DB::table('order_events')->where('order_id', $first['id'])->first(['event_type', 'new_value', 'source'])));
    }

    public function test_delivered_marks_paid_and_changes_are_logged_with_the_admin(): void
    {
        $id = $this->order(['status' => 'shipped']);
        $this->patchJson("/rest/v1/orders?id=eq.$id", ['status' => 'delivered'], $this->staff())->assertNoContent();
        $this->assertSame('paid', DB::table('orders')->where('id', $id)->value('payment_status'));
        $events = DB::table('order_events')->where('order_id', $id)->orderBy('field')->get(['field', 'old_value', 'new_value', 'source', 'actor_id']);
        $this->assertSame(['payment_status', 'status'], $events->pluck('field')->all());
        $this->assertSame(['shipped', 'delivered', 'admin', $this->staffId], [$events[1]->old_value, $events[1]->new_value, $events[1]->source, $events[1]->actor_id]);
    }

    public function test_late_incomplete_draft_is_dropped_but_a_fresh_one_queues_its_sms(): void
    {
        $h = $this->staff();
        $draft = ['customer_id' => $this->cust, 'customer_name' => 'S', 'customer_phone' => '01900000000', 'customer_address' => 'x', 'status' => 'abandoned'];
        $this->postJson('/rest/v1/orders', $draft, $h)->assertStatus(201);
        $this->assertSame(1, DB::table('order_sms_jobs')->where('order_status', 'abandoned')->count());

        $this->order(['customer_phone' => '01722442364', 'status' => 'confirmed', 'created_at' => now('UTC')->subHours(2)]);
        $this->postJson('/rest/v1/orders', ['customer_phone' => '01722442364'] + $draft, $h)->assertStatus(201);
        // dropped before the advance-payment rule runs, exactly like Supabase's trigger order
        $this->postJson('/rest/v1/orders', ['customer_phone' => '01722442364', 'requires_advance_payment' => true] + $draft, $h)->assertStatus(201);
        $this->assertSame(0, DB::table('orders')->where('customer_phone', '01722442364')->where('status', 'abandoned')->count());
    }

    public function test_real_order_trashes_the_phones_incomplete_draft(): void
    {
        $draft = $this->order(['status' => 'abandoned', 'customer_phone' => '01733333333']);
        DB::table('abandoned_checkouts')->insert(['id' => (string) Str::uuid(), 'customer_phone' => '01733333333', 'cart_items' => '[]', 'status' => 'pending', 'expires_at' => now()]);
        $this->postJson('/rest/v1/orders', ['customer_id' => $this->cust, 'customer_name' => 'S', 'customer_phone' => '01733333333', 'customer_address' => 'x'], $this->staff())->assertStatus(201);
        $this->assertSame(1, (int) DB::table('orders')->where('id', $draft)->value('is_deleted'));
        $this->assertSame('converted', DB::table('abandoned_checkouts')->value('status'));
    }

    public function test_advance_payment_rule_and_gateway_sync(): void
    {
        $h = $this->staff();
        $this->postJson('/rest/v1/orders', ['customer_id' => $this->cust, 'customer_name' => 'S', 'customer_phone' => '1', 'customer_address' => 'x',
            'requires_advance_payment' => true], $h)->assertStatus(400)->assertJsonPath('code', 'P0001');
        $this->postJson('/rest/v1/site_settings', ['key' => 'payment_gateway', 'value' => ['is_enabled' => true, 'is_sandbox' => false, 'api_key' => 'SECRET']], $h)->assertStatus(201);
        $this->assertSame(['is_enabled' => true, 'is_sandbox' => false], json_decode(DB::table('site_settings')->where('key', 'payment_gateway_public')->value('value'), true));
    }

    // ---------------- rpc ----------------

    public function test_admin_auth_context_only_for_yourself(): void
    {
        $h = $this->staff();
        $this->rpc('get_admin_auth_context', ['_user_id' => $this->staffId], $h)->assertExactJson(['roles' => ['staff'], 'permissions' => ['landing.view']]);
        $this->rpc('get_admin_auth_context', ['_user_id' => (string) Str::uuid()], $h)->assertExactJson(['roles' => [], 'permissions' => []]);
    }

    public function test_storefront_bootstrap_respects_public_settings(): void
    {
        DB::table('site_settings')->insert([['id' => (string) Str::uuid(), 'key' => 'site_info', 'value' => '{"name":"Zabely"}'],
            ['id' => (string) Str::uuid(), 'key' => 'sms_config', 'value' => '{"key":"SECRET"}']]);
        DB::table('banners')->insert([['id' => (string) Str::uuid(), 'image_url' => 'b.jpg', 'sort_order' => 2, 'is_active' => 1],
            ['id' => (string) Str::uuid(), 'image_url' => 'a.jpg', 'sort_order' => 1, 'is_active' => 1],
            ['id' => (string) Str::uuid(), 'image_url' => 'off.jpg', 'sort_order' => 0, 'is_active' => 0]]);
        $anon = $this->rpc('storefront_bootstrap', [], $this->anon())->assertOk()->json();
        $this->assertSame([['key' => 'site_info', 'value' => ['name' => 'Zabely']]], $anon['site_settings']);
        $this->assertSame(['a.jpg', 'b.jpg'], array_column($anon['banners'], 'image_url'));
        $this->assertNull($anon['footer_settings']);
        $this->assertNull($anon['header_menu']);
        $this->assertCount(2, $this->rpc('storefront_bootstrap', [], $this->staff())->json('site_settings'));
    }

    public function test_dashboard_costs_and_review_phones_are_staff_only(): void
    {
        $this->order(['status' => 'delivered', 'total' => 3499]);
        $this->order(['status' => 'abandoned', 'total' => 100]);
        $this->rpc('admin_dashboard_summary', ['_today_start' => now('UTC')->subDay()->toIso8601String()], $this->anon())
            ->assertStatus(400)->assertJsonPath('message', 'Not authorized');
        $s = $this->rpc('admin_dashboard_summary', ['_today_start' => now('UTC')->subDay()->toIso8601String()], $this->staff())->assertOk()->json();
        $this->assertSame([2, 1, 1, 3499, 1, 3499, 100], [$s['total'], $s['delivered'], $s['abandoned'], $s['totalRevenue'], $s['saleCount'], $s['aov'], $s['conversionRate']]);

        $this->rpc('staff_product_costs', [], $this->anon())->assertStatus(401)->assertJsonPath('code', '42501');
        $this->rpc('staff_product_costs', ['_product_ids' => [$this->prod]], $this->staff())->assertExactJson([['product_id' => $this->prod, 'cost_price' => 2100, 'extra_cost' => null]]);
        $this->rpc('admin_list_review_phones', [], $this->staff())->assertStatus(403);
        $this->rpc('admin_list_review_phones', [], $this->staff('admin'))->assertOk();
    }

    public function test_public_order_lookup_needs_number_and_secret_key(): void
    {
        $id = $this->order(['order_number' => '168', 'status' => 'shipped', 'total' => 3499]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 3499, 'total' => 3499]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->prod, 'image_url' => 'rack.jpg']);
        $this->rpc('public_order_lookup_secure', ['_order_number' => '#168', '_access_key' => (string) Str::uuid()], $this->anon())->assertOk();
        $this->assertSame('null', $this->rpc('public_order_lookup_secure', ['_order_number' => '#168', '_access_key' => (string) Str::uuid()], $this->anon())->getContent());
        $res = $this->rpc('public_order_lookup_secure', ['_order_number' => '#168', '_access_key' => $id], $this->anon())->assertOk()->json();
        $this->assertSame(['shipped', 3499, 'rack.jpg'], [$res['order']['status'], $res['order']['total'], $res['items'][0]['product_image']]);
        $this->assertSame('"168"', $this->rpc('public_order_number', ['_order_id' => $id], $this->anon())->getContent());
    }

    public function test_confirm_incomplete_order_builds_items_and_takes_stock(): void
    {
        $id = $this->order(['status' => 'abandoned', 'shipping_cost' => 130,
            'notes' => json_encode(['cart_data' => [['productId' => $this->prod, 'quantity' => 2, 'price' => 3499]], 'customer_note' => 'Call first'])]);
        $h = $this->staff();
        $this->rpc('confirm_incomplete_order', ['_order_id' => $id], $h)->assertExactJson(['success' => true, 'idempotent' => false]);
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame(['confirmed', '6998.00', '7128.00', 'Call first'], [$o->status, $o->subtotal, $o->total, $o->notes]);
        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->rpc('confirm_incomplete_order', ['_order_id' => $id], $h)->assertExactJson(['success' => true, 'idempotent' => true]);
    }

    public function test_review_is_verified_only_for_a_delivered_buyer(): void
    {
        $delivered = $this->order(['status' => 'delivered', 'customer_phone' => '8801722442364']);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $delivered, 'product_id' => $this->prod, 'product_name' => 'Rack',
            'product_price' => 2999, 'quantity' => 1, 'total' => 2999]);
        $post = fn (array $r) => $this->postJson('/rest/v1/product_reviews', $r + ['product_id' => $this->prod, 'rating' => 5, 'customer_name' => 'A'], $this->anon())->assertStatus(201);
        $post(['customer_phone' => '01722-442364', 'is_verified' => false]);
        $post(['customer_phone' => '01999999999', 'is_verified' => true]);
        $post([]);
        $v = fn ($phone) => (int) DB::table('product_reviews')->where('customer_phone', $phone)->value('is_verified');
        $this->assertSame([1, 0, 0], [$v('01722-442364'), $v('01999999999'), (int) DB::table('product_reviews')->whereNull('customer_phone')->value('is_verified')]);
    }

    public function test_follow_up_call_keeps_the_order_pending(): void
    {
        $id = $this->order();
        $this->rpc('staff_set_follow_up', ['_order_id' => $id, '_reason' => 'no_answer', '_follow_up_at' => now()->addHours(3)->toIso8601String()], $this->staff('staff'))
            ->assertStatus(403);
        $h = $this->staff('super_admin');
        $this->rpc('staff_set_follow_up', ['_order_id' => $id, '_reason' => 'nonsense', '_follow_up_at' => now()->addHours(3)->toIso8601String()], $h)->assertStatus(400);
        $this->rpc('staff_set_follow_up', ['_order_id' => $id, '_reason' => 'busy', '_follow_up_at' => now()->subDay()->toIso8601String()], $h)->assertStatus(400);
        $at = now('UTC')->addHours(3)->startOfMinute();
        $this->rpc('staff_set_follow_up', ['_order_id' => $id, '_reason' => 'call_back', '_note' => 'after Asr', '_follow_up_at' => $at->toIso8601String()], $h)
            ->assertOk()->assertJsonPath('call_status', 'waiting_for_call');
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame(['pending', 'waiting_for_call', 'call back — after Asr'], [$o->status, $o->call_status, $o->follow_up_note]);
        $this->assertSame($at->format('Y-m-d H:i'), substr($o->follow_up_at, 0, 16));
        $this->assertTrue(DB::table('order_events')->where('order_id', $id)->where('event_type', 'follow_up_scheduled')->exists());
        // Back to New.
        $this->rpc('staff_set_follow_up', ['_order_id' => $id, '_clear' => true], $h)->assertOk();
        $this->assertNull(DB::table('orders')->where('id', $id)->value('call_status'));
        // Only pending orders.
        $done = $this->order(['status' => 'confirmed']);
        $this->rpc('staff_set_follow_up', ['_order_id' => $done, '_reason' => 'busy', '_follow_up_at' => $at->toIso8601String()], $h)->assertStatus(400);
    }

    public function test_receive_return_restocks_once(): void
    {
        $id = $this->order(['status' => 'partial_delivered', 'consignment_id' => '324424944']);
        $item = (string) Str::uuid();
        DB::table('order_items')->insert(['id' => $item, 'order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 3499, 'quantity' => 1, 'total' => 3499]);
        $h = $this->staff();
        $args = ['_order_id' => $id, '_items' => [['order_item_id' => $item, 'good_qty' => 1, 'damaged_qty' => 0]]];
        $this->rpc('staff_receive_return', $args, $h)->assertExactJson(['success' => true, 'restocked' => 1, 'previous_status' => 'partial_delivered']);
        $this->assertSame(['partial_delivered', 'inspected'], array_values((array) DB::table('orders')->where('id', $id)->first(['status', 'return_status'])));
        $this->assertSame(11, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->rpc('staff_receive_return', $args, $h)->assertStatus(400)->assertJsonPath('message', 'Return already received for this order');

        // all items damaged: nothing restocked, inspection still saved
        $id2 = $this->order(['status' => 'returned']);
        $item2 = (string) Str::uuid();
        DB::table('order_items')->insert(['id' => $item2, 'order_id' => $id2, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 1, 'quantity' => 1, 'total' => 1]);
        $this->rpc('record_return_inspection', ['_order_id' => $id2, '_items' => [['order_item_id' => $item2, 'good_qty' => 0, 'damaged_qty' => 1]]], $h)
            ->assertExactJson(['success' => true, 'restocked' => 0]);
        $this->assertSame(0, (int) DB::table('return_inspections')->where('order_item_id', $item2)->value('restocked'));
        $this->rpc('does_not_exist', [], $h)->assertStatus(404)->assertJsonPath('code', 'PGRST202');
    }

    public function test_partial_return_restocks_only_what_came_back_and_keeps_income(): void
    {
        $h = $this->staff();
        // 3 units, courier collected 4000 of 9000: staff says 1 unit came back, 2 stayed with the customer.
        $id = $this->order(['status' => 'partial_delivered', 'consignment_id' => '777', 'cod_collected' => 4000]);
        $item = (string) Str::uuid();
        DB::table('order_items')->insert(['id' => $item, 'order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 3000, 'quantity' => 3, 'total' => 9000, 'cost_price' => 1000]);
        $this->rpc('staff_receive_return', ['_order_id' => $id, '_items' => [['order_item_id' => $item, 'good_qty' => 1, 'damaged_qty' => 0]]], $h)->assertOk();
        $this->assertSame(['partial_delivered', 'inspected'], array_values((array) DB::table('orders')->where('id', $id)->first(['status', 'return_status'])));
        $this->assertSame(11, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->assertTrue(DB::table('order_events')->where('order_id', $id)->where('event_type', 'return_received')->exists());
        // goods cost counts only the 2 units the customer kept
        $row = \App\Support\Finance\OrderFinance::rows(fn ($q) => $q->where('o.id', $id))[0];
        $this->assertEquals(2000, $row['goods_cost']);

        // The courier-data path: cash of only the delivery charge proves nothing was sold, so everything is restocked.
        $b = $this->order(['status' => 'partial_delivered', 'consignment_id' => '778', 'cod_collected' => 200]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $b, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 2999, 'quantity' => 1, 'total' => 2999]);
        $r = \App\Support\Courier\CourierDb::returnSignal($b, 'received', 'polling', 'x');
        $this->assertSame(['applied', 'partial_delivered', 1], [$r['result'], $r['status'], $r['restocked']]);
        $this->assertSame(12, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->assertSame('partial_delivered', DB::table('orders')->where('id', $b)->value('status'));

        // Cash larger than a unit: the courier data cannot tell which units came back, so nothing is touched.
        $c = $this->order(['status' => 'partial_delivered', 'consignment_id' => '779', 'cod_collected' => 4000]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $c, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 3000, 'quantity' => 3, 'total' => 9000]);
        $r = \App\Support\Courier\CourierDb::returnSignal($c, 'received', 'polling', 'x');
        $this->assertSame(['ignored', 'needs_item_choice'], [$r['result'], $r['reason']]);
        $this->assertSame(12, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
    }
}
