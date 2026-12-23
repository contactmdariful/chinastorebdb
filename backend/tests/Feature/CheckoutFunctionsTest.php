<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** abandoned-checkout (capture / convert / cleanup / expire), track-order, check-duplicate-order. */
class CheckoutFunctionsTest extends TestCase
{
    use RefreshDatabase;

    private string $rack;

    private string $mug;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->rack = (string) Str::uuid();
        $this->mug = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->rack, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        DB::table('products')->insert(['id' => $this->mug, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 250.5]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/p/b.webp', 'sort_order' => 2]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/p/a.webp', 'sort_order' => 1]);
    }

    private function fn(string $name, mixed $body, array $headers = [])
    {
        $this->app['auth']->forgetGuards();
        $server = ['CONTENT_TYPE' => 'application/json', 'REMOTE_ADDR' => '198.51.100.7', 'HTTP_USER_AGENT' => 'Mozilla/5.0 Test'];
        foreach ($headers as $k => $v) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $k))] = $v;
        }

        return $this->call('POST', "/functions/v1/$name", [], [], [], $server, is_string($body) ? $body : json_encode($body));
    }

    private function capture(array $over = []): array
    {
        return array_merge([
            'action' => 'capture', 'draft_id' => (string) Str::uuid(), 'phone' => '০১৭১২-৩৪৫৬৭৮', 'name' => ' Rahim ', 'address' => 'Mirpur 10, Dhaka',
            'device_id' => 'dev-1', 'shipping_zone' => 'outside_dhaka',
            'cart_data' => [['productId' => $this->rack, 'productName' => 'Rack', 'price' => 500, 'quantity' => 2, 'size' => 'L', 'color' => null, 'image' => 'x']],
            'meta_context' => null,
        ], $over);
    }

    private function staff(): array
    {
        $id = (string) Str::uuid();
        $email = 'staff-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'manager']);
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['Authorization' => "Bearer $token", 'user_id' => $id];
    }

    public function test_capture_saves_the_draft_and_one_incomplete_mirror_order(): void
    {
        $clickMs = (int) (microtime(true) * 1000) - 60_000;
        $fbp = 'fb.1.'.$clickMs.'.987654';
        $body = $this->capture(['meta_context' => ['fbp' => $fbp, 'fbclid' => 'IwAR_x-1', 'event_source_url' => 'https://chinastorebdb.com/checkout?phone=1', 'click_observed_at' => $clickMs]]);
        $this->fn('abandoned-checkout', $body)->assertOk()->assertExactJson(['success' => true, 'saved' => true, 'draft_id' => $body['draft_id']]);

        $draft = DB::table('abandoned_checkouts')->where('id', $body['draft_id'])->first();
        $this->assertSame(['8801712345678', 'Rahim', 'pending', '1000.00', '1130.00', '50.00', 'new_customer'],
            [$draft->customer_phone, $draft->customer_name, $draft->status, $draft->subtotal, $draft->total, $draft->rating, $draft->rating_source]);
        // Unknown keys dropped like zod. (JSON columns keep keys sorted, as Postgres jsonb did: compare by key.)
        $this->assertEquals([['productId' => $this->rack, 'productName' => 'Rack', 'price' => 500, 'quantity' => 2, 'size' => 'L', 'color' => null]],
            json_decode($draft->cart_items, true));

        $order = DB::table('orders')->where('id', $draft->converted_order_id)->first();
        $this->assertSame(['abandoned', '8801712345678', 'outside_dhaka', '130.00', '1130.00', 50, 'dev-1'],
            [$order->status, $order->customer_phone, $order->shipping_zone, $order->shipping_cost, $order->total, (int) $order->risk_score, $order->device_id]);
        $this->assertNotEmpty($order->order_number);
        $this->assertSame(['source' => 'abandoned_checkout', 'rating' => 50, 'rating_source' => 'new_customer'],
            array_diff_key(json_decode($order->notes, true), ['cart_data' => 1]));
        $this->assertSame([$fbp, 'IwAR_x-1', 'facebook', 'https://chinastorebdb.com/checkout', 'Mozilla/5.0 Test', '198.51.100.7'],
            [$order->fbp, $order->fb_click_id, $order->fb_source, $order->meta_checkout_url, $order->meta_client_user_agent, $order->ip_address]);
        $this->assertNotNull($order->meta_click_time);
        $this->assertTrue(DB::table('order_sms_jobs')->where('order_id', $order->id)->where('order_status', 'abandoned')->exists());
        $this->assertSame('Rahim', DB::table('customers')->where('phone', '8801712345678')->value('name'));

        // The same session again: draft and mirror are updated, never duplicated.
        $this->travel(2)->minutes();
        $this->fn('abandoned-checkout', $this->capture(['draft_id' => $body['draft_id'], 'name' => 'Rahim Uddin', 'shipping_zone' => 'inside_dhaka']))->assertOk();
        $this->assertSame(1, DB::table('orders')->count());
        $this->assertSame(['Rahim Uddin', '80.00'], [DB::table('orders')->value('customer_name'), DB::table('orders')->value('shipping_cost')]);
        $this->assertSame('Rahim Uddin', DB::table('abandoned_checkouts')->value('customer_name'));
        // Identical values again still count as saved (matched rows, not MySQL "changed rows").
        $this->fn('abandoned-checkout', $this->capture(['draft_id' => $body['draft_id'], 'name' => 'Rahim Uddin', 'shipping_zone' => 'inside_dhaka']))
            ->assertOk()->assertJson(['saved' => true]);
    }

    public function test_capture_protects_other_sessions_and_staff_managed_orders(): void
    {
        $body = $this->capture();
        $this->fn('abandoned-checkout', $body)->assertOk();
        $this->fn('abandoned-checkout', $this->capture(['draft_id' => $body['draft_id'], 'device_id' => 'other']))
            ->assertOk()->assertJson(['skipped' => true, 'code' => 'DRAFT_PROTECTED']);
        $this->fn('abandoned-checkout', $this->capture(['draft_id' => $body['draft_id'], 'phone' => '01812345678']))
            ->assertJson(['code' => 'DRAFT_PROTECTED']);

        // A second session for the same phone does not touch the existing incomplete order.
        $mirror = DB::table('orders')->first();
        DB::table('orders')->where('id', $mirror->id)->update(['customer_name' => 'Edited by staff']);
        $this->fn('abandoned-checkout', $this->capture(['device_id' => 'dev-2', 'name' => 'Someone']))->assertOk()->assertJson(['saved' => true]);
        $this->assertSame(1, DB::table('orders')->count());
        $this->assertSame('Edited by staff', DB::table('orders')->value('customer_name'));
    }

    public function test_returning_visitor_refreshes_an_untouched_incomplete_order_and_keeps_the_landing_page(): void
    {
        DB::table('landing_pages')->insert(['id' => (string) Str::uuid(), 'slug' => 'shoe-rack', 'title' => 'Shoe rack', 'status' => 'published']);
        $first = $this->capture(['name' => 'Rahim']);
        $this->fn('abandoned-checkout', $first)->assertOk();
        $mirror = DB::table('orders')->first();
        // Same phone, new session, new details, opened from a landing page: the untouched order follows it.
        $second = $this->capture(['device_id' => 'dev-2', 'name' => 'Rahim Uddin', 'address' => 'New address 5, Dhaka', 'landing_slug' => 'shoe-rack']);
        $this->fn('abandoned-checkout', $second)->assertOk()->assertJson(['saved' => true]);
        $this->assertSame(1, DB::table('orders')->count());
        $row = DB::table('orders')->first();
        $this->assertSame([$mirror->id, 'Rahim Uddin', 'New address 5, Dhaka', 'shoe-rack'], [$row->id, $row->customer_name, $row->customer_address, $row->landing_slug]);
        $this->assertSame($mirror->id, DB::table('abandoned_checkouts')->where('id', $second['draft_id'])->value('converted_order_id'));
        // Its later edits keep following the same order.
        $this->fn('abandoned-checkout', array_merge($second, ['name' => 'Rahim U.']))->assertOk();
        $this->assertSame('Rahim U.', DB::table('orders')->value('customer_name'));
        // A call started on it: nothing is overwritten any more.
        DB::table('orders')->where('id', $mirror->id)->update(['call_status' => 'calling']);
        $this->fn('abandoned-checkout', $this->capture(['device_id' => 'dev-3', 'name' => 'Other']))->assertOk();
        $this->assertSame('Rahim U.', DB::table('orders')->value('customer_name'));
        // An unknown landing page is never stored.
        DB::table('abandoned_checkouts')->delete();
        DB::table('orders')->delete();
        $this->fn('abandoned-checkout', $this->capture(['landing_slug' => 'no-such-page']))->assertOk();
        $this->assertNull(DB::table('orders')->value('landing_slug'));
    }

    public function test_capture_validation_products_free_shipping_and_recent_order(): void
    {
        $this->fn('abandoned-checkout', $this->capture(['phone' => '12345']))->assertStatus(400)->assertJson(['code' => 'DRAFT_INVALID_INPUT']);
        $this->fn('abandoned-checkout', $this->capture(['cart_data' => [['productId' => $this->rack, 'productName' => 'R', 'price' => '500', 'quantity' => 1]]]))
            ->assertStatus(400)->assertJson(['code' => 'DRAFT_INVALID_INPUT']);
        $this->fn('abandoned-checkout', $this->capture(['cart_data' => [['productId' => (string) Str::uuid(), 'productName' => 'X', 'price' => 1, 'quantity' => 1]]]))
            ->assertStatus(400)->assertJson(['code' => 'DRAFT_INVALID_PRODUCTS']);

        DB::table('products')->update(['free_shipping' => 1]);
        $body = $this->capture(['cart_data' => [['productId' => $this->mug, 'productName' => 'Mug', 'price' => 250.5, 'quantity' => 1]]]);
        $this->fn('abandoned-checkout', $body)->assertOk();
        $this->assertSame(['0.00', '250.50'], [DB::table('orders')->value('shipping_cost'), DB::table('orders')->value('total')]);

        DB::table('orders')->update(['status' => 'pending']); // now a real order of this phone + device
        $this->fn('abandoned-checkout', $this->capture())->assertOk()->assertJson(['skipped' => true, 'code' => 'DRAFT_ORDER_EXISTS']);
    }

    public function test_convert_only_for_the_verified_real_order(): void
    {
        $body = $this->capture();
        $this->fn('abandoned-checkout', $body)->assertOk();
        $orderId = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $orderId, 'order_number' => '50', 'customer_id' => DB::table('customers')->value('id'),
            'customer_name' => 'Rahim', 'customer_phone' => '8801712345678', 'customer_address' => 'Mirpur 10, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'status' => 'pending', 'device_id' => 'dev-1', 'subtotal' => 1, 'total' => 1]);

        $convert = ['action' => 'convert', 'draft_id' => $body['draft_id'], 'device_id' => 'dev-1', 'order_id' => $orderId];
        $this->fn('abandoned-checkout', ['device_id' => 'x'] + $convert)->assertOk()->assertExactJson(['success' => true, 'skipped' => true]);
        $this->fn('abandoned-checkout', ['order_id' => (string) Str::uuid()] + $convert)->assertStatus(403)->assertJson(['code' => 'DRAFT_ORDER_NOT_VERIFIED']);
        $this->fn('abandoned-checkout', ['order_id' => 'nope'] + $convert)->assertStatus(400);
        $this->fn('abandoned-checkout', $convert)->assertOk()->assertExactJson(['success' => true, 'converted' => true]);
        $this->assertSame(['converted', $orderId], array_values((array) DB::table('abandoned_checkouts')->first(['status', 'converted_order_id'])));
    }

    public function test_cleanup_archives_only_for_staff(): void
    {
        $this->fn('abandoned-checkout', $this->capture())->assertOk();
        $this->fn('abandoned-checkout', ['action' => 'cleanup'])->assertStatus(400)->assertJson(['message' => 'Phone required']);
        $this->fn('abandoned-checkout', ['action' => 'cleanup', 'phone' => '01712345678'])->assertOk()->assertExactJson(['success' => true, 'archived' => 0]);
        $this->assertSame(0, (int) DB::table('orders')->value('is_deleted'));

        $staff = $this->staff();
        $this->fn('abandoned-checkout', ['action' => 'cleanup', 'phone' => '01712345678'], ['Authorization' => $staff['Authorization']])
            ->assertOk()->assertExactJson(['success' => true]);
        $order = DB::table('orders')->first();
        $this->assertSame(1, (int) $order->is_deleted);
        $this->assertNotNull($order->deleted_at);
        $log = DB::table('activity_logs')->first();
        $this->assertSame([$staff['user_id'], 'archive_incomplete_order', $order->id], [$log->user_id, $log->action, $log->entity_id]);
        $this->assertEquals(['order_number' => $order->order_number, 'source' => 'reset_limit'], json_decode($log->details, true));
    }

    public function test_expire_unknown_action_and_bad_json(): void
    {
        $body = $this->capture();
        $this->fn('abandoned-checkout', $body)->assertOk();
        DB::table('abandoned_checkouts')->update(['expires_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s.u')]);
        $this->fn('abandoned-checkout', ['action' => 'expire'])->assertOk()->assertExactJson(['success' => true, 'expired' => 1]);
        $this->assertSame('expired', DB::table('abandoned_checkouts')->value('status'));
        $this->fn('abandoned-checkout', ['action' => 'save'])->assertStatus(400)->assertJson(['message' => 'Unknown action']);
        $this->fn('abandoned-checkout', '{oops')->assertStatus(500)->assertJson(['success' => false]);
    }

    private function realOrder(string $number, string $status = 'shipped', array $over = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'order_number' => $number, 'customer_id' => $customer,
            'customer_name' => 'Rahim Uddin Ahmed', 'customer_phone' => '8801712345678', 'customer_address' => 'House 12, Road 5, Mirpur, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'status' => $status, 'subtotal' => 1000, 'shipping_cost' => 60, 'total' => 1060,
            'tracking_code' => 'SF1', 'ip_address' => '192.0.2.10', 'notes' => 'private note'], $over));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $this->rack, 'product_name' => 'Rack',
            'product_price' => 500, 'cost_price' => 333.77, 'quantity' => 2, 'total' => 1000, 'size' => 'L']);

        return $id;
    }

    public function test_track_order_returns_only_public_masked_fields(): void
    {
        $id = $this->realOrder('185');
        $this->realOrder('186', 'pending', ['is_deleted' => 1]);
        $r = $this->fn('track-order', ['order_number' => ' 185 '])->assertOk();
        $o = $r->json('orders.0');
        $this->assertCount(1, $r->json('orders'));
        $this->assertSame(['created_at', 'customer_address', 'customer_name', 'id', 'items', 'order_number', 'shipping_cost', 'shipping_zone',
            'status', 'subtotal', 'total', 'tracking_code', 'updated_at'], collect(array_keys($o))->sort()->values()->all());
        $this->assertSame(['185', 'shipped', 1060, 'Rahim U*** A***', '***, Mirpur, Dhaka'],
            [$o['order_number'], $o['status'], $o['total'], $o['customer_name'], $o['customer_address']]);
        $this->assertMatchesRegularExpression('/T.*\+00:00$/', $o['created_at']);
        $this->assertEquals(['product_name' => 'Rack', 'quantity' => 2, 'size' => 'L', 'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/p/a.webp'],
            array_intersect_key($o['items'][0], array_flip(['product_name', 'quantity', 'size', 'image_url'])));
        $text = $r->getContent();
        $this->assertArrayNotHasKey('cost_price', $o['items'][0]);
        foreach (['8801712345678', '192.0.2.10', 'private note', 'House 12', 'Uddin', '333.77'] as $secret) {
            $this->assertStringNotContainsString($secret, $text);
        }

        $this->assertSame($id, $this->fn('track-order', ['phone' => '017 1234 5678'])->assertOk()->json('orders.0.id'));
        $this->fn('track-order', ['phone' => '12'])->assertStatus(400)->assertJson(['error' => 'Invalid phone number']);
        $this->fn('track-order', [])->assertStatus(400)->assertJson(['error' => 'Phone number or Order ID is required']);
        $this->fn('track-order', ['order_number' => '999'])->assertOk()->assertExactJson(['orders' => []]);
        $this->get('/functions/v1/track-order')->assertStatus(405);
    }

    public function test_check_duplicate_order(): void
    {
        $this->realOrder('185', 'confirmed');
        $this->realOrder('186', 'cancelled');
        $this->realOrder('187', 'delivered');
        $r = $this->fn('check-duplicate-order', ['phone' => '01712345678', 'product_ids' => [$this->rack, $this->mug]])->assertOk();
        $this->assertEqualsCanonicalizing([
            ['productName' => 'Rack', 'orderNumber' => '185', 'status' => 'confirmed', 'warningType' => 'active'],
            ['productName' => 'Rack', 'orderNumber' => '186', 'status' => 'cancelled', 'warningType' => 'cancelled'],
        ], $r->json('duplicates'));
        $this->fn('check-duplicate-order', ['phone' => '01712345678', 'product_ids' => [$this->mug]])->assertOk()->assertExactJson(['duplicates' => []]);
        $this->fn('check-duplicate-order', ['phone' => '017', 'product_ids' => [$this->rack]])->assertStatus(400)->assertExactJson(['duplicates' => []]);
        $this->fn('check-duplicate-order', ['phone' => '01712345678', 'product_ids' => []])->assertStatus(400);
        $this->assertSame(['01712345678', '8801712345678', '+8801712345678'], \App\Functions\CheckDuplicateOrder::phoneVariants('01712345678'));
        $this->assertSame(['+880 1712-345678', '8801712345678', '01712345678', '+8801712345678'], \App\Functions\CheckDuplicateOrder::phoneVariants('+880 1712-345678'));
    }
}
