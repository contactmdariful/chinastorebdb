<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class CustomerPortalTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;

    private string $prod;

    private array $h;

    protected function setUp(): void
    {
        parent::setUp();
        $uid = (string) Str::uuid();
        DB::table('users')->insert(['id' => $uid, 'email' => '01712345678@customer.local', 'password' => bcrypt('Pass1234')]);
        $this->cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'Rahim Uddin', 'phone' => '01712345678', 'auth_user_id' => $uid]);
        $this->prod = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->prod, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500, 'is_active' => 1]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->prod, 'image_url' => 'https://x/a.webp', 'sort_order' => 0]);
        $this->h = ['Authorization' => 'Bearer '.$this->postJson('/auth/v1/token?grant_type=password', ['email' => '01712345678@customer.local', 'password' => 'Pass1234'])->json('access_token')];
    }

    private function portal(string $action, array $body = [], ?array $h = null)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/customer-portal', ['action' => $action] + $body, $h ?? $this->h);
    }

    private function order(string $status, array $o = [], ?string $customer = null, string $phone = '8801712345678'): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'order_number' => (string) random_int(1000, 99999), 'customer_id' => $customer ?? $this->cust, 'status' => $status,
            'customer_name' => 'Rahim Uddin', 'customer_phone' => $phone, 'customer_address' => 'House 1, Mirpur, Dhaka', 'subtotal' => 1000, 'shipping_cost' => 60, 'total' => 1060], $o));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 500, 'quantity' => 2, 'total' => 1000, 'cost_price' => 300]);

        return $id;
    }

    public function test_requires_a_customer_account_and_shows_only_own_orders(): void
    {
        $this->portal('overview', [], [])->assertStatus(401);
        $mine = $this->order('shipped');
        $other = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $other, 'name' => 'Karim', 'phone' => '01800000000']);
        $theirs = $this->order('delivered', [], $other, '8801800000000');
        // an old order placed as a guest under the same phone (no matching customer_id) still belongs to the account
        $guest = $this->order('delivered', [], $other, '8801712345678');

        $r = $this->portal('orders')->assertOk();
        $ids = collect($r->json('orders'))->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$mine, $guest], $ids);
        $this->assertNotContains($theirs, $ids);
        $o = collect($r->json('orders'))->firstWhere('id', $mine);
        $this->assertSame('House 1, Mirpur, Dhaka', $o['customer_address']); // full, not masked
        $this->assertArrayNotHasKey('admin_notes', $o);
        $this->assertArrayNotHasKey('cost_price', $o['items'][0]);
        $this->assertSame('https://x/a.webp', $o['items'][0]['image_url']);
        $this->portal('order', ['order_id' => $theirs])->assertStatus(404);
        $this->portal('order', ['order_id' => $mine])->assertOk()->assertJsonPath('order.items.0.slug', 'rack');

        $ov = $this->portal('overview')->assertOk();
        $this->assertSame([2, 1, 1], [$ov->json('stats.total'), $ov->json('stats.in_progress'), $ov->json('stats.delivered')]);
    }

    public function test_return_request_rules_and_payments(): void
    {
        $fresh = $this->order('delivered', ['delivered_at' => now('UTC')->subDays(2)->format('Y-m-d H:i:s.u')]);
        $old = $this->order('delivered', ['delivered_at' => now('UTC')->subDays(20)->format('Y-m-d H:i:s.u')]);
        $item = DB::table('order_items')->where('order_id', $fresh)->value('id');

        $this->portal('request-return', ['order_id' => $old, 'reason' => 'damaged', 'items' => [['order_item_id' => $item, 'quantity' => 1]]])->assertStatus(422);
        $this->portal('request-return', ['order_id' => $fresh, 'reason' => 'nonsense'])->assertStatus(400);
        $this->portal('request-return', ['order_id' => $fresh, 'reason' => 'damaged', 'items' => []])->assertStatus(400);
        $this->portal('request-return', ['order_id' => $fresh, 'reason' => 'damaged', 'items' => [['order_item_id' => $item, 'quantity' => 9]]])->assertOk();
        $this->assertSame(2, (int) json_decode(DB::table('return_requests')->where('order_id', $fresh)->value('items'), true)[0]['quantity']); // capped at what was bought
        $this->assertTrue(DB::table('order_events')->where('order_id', $fresh)->where('event_type', 'return_requested')->exists());
        $this->portal('request-return', ['order_id' => $fresh, 'reason' => 'damaged', 'items' => [['order_item_id' => $item, 'quantity' => 1]]])->assertStatus(422); // once

        $r = $this->portal('returns')->assertOk();
        $this->assertSame('requested', $r->json('requests.0.status'));
        $id = $r->json('requests.0.id');
        $this->portal('cancel-return', ['id' => $id])->assertOk();
        $this->assertSame('cancelled', DB::table('return_requests')->where('id', $id)->value('status'));

        $p = $this->portal('payments')->assertOk();
        $this->assertEquals(2120, $p->json('paid_total'));
        $this->assertEquals(0, $p->json('due_total'));
    }

    public function test_wishlist_addresses_and_reviews(): void
    {
        $this->portal('wishlist-toggle', ['product_id' => $this->prod])->assertOk()->assertJsonPath('saved', true);
        $this->assertSame('Rack', $this->portal('wishlist')->json('items.0.name'));
        $this->portal('wishlist-toggle', ['product_id' => $this->prod])->assertOk()->assertJsonPath('saved', false);
        $this->portal('wishlist-toggle', ['product_id' => (string) Str::uuid()])->assertStatus(404);

        $a = ['label' => 'Home', 'name' => 'Rahim', 'phone' => '01712345678', 'address' => 'House 1, Road 2', 'city' => 'Dhaka', 'area' => 'Mirpur'];
        $this->portal('address-save', ['phone' => '123'] + $a)->assertStatus(400);
        $first = $this->portal('address-save', $a)->assertOk()->json('id');
        $second = $this->portal('address-save', ['label' => 'Office', 'address' => 'Tower 5, Banani'] + $a)->assertOk()->json('id');
        $list = $this->portal('addresses')->json('addresses');
        $this->assertSame([$first, true], [$list[0]['id'], $list[0]['is_default']]); // the first one is the default
        $this->portal('address-default', ['id' => $second])->assertOk();
        $this->assertSame('Tower 5, Banani', DB::table('customers')->where('id', $this->cust)->value('address')); // checkout pre-fill follows
        $this->portal('address-delete', ['id' => $second])->assertOk();
        $this->assertSame('House 1, Road 2', DB::table('customers')->where('id', $this->cust)->value('address'));
        $this->portal('address-delete', ['id' => (string) Str::uuid()])->assertStatus(404);

        // reviews: only for delivered products, once, and they wait for approval
        $this->portal('review-save', ['product_id' => $this->prod, 'rating' => 5])->assertStatus(422);
        $this->order('delivered');
        $this->assertSame($this->prod, $this->portal('reviews')->json('to_review.0.product_id'));
        $this->portal('review-save', ['product_id' => $this->prod, 'rating' => 9])->assertStatus(400);
        $this->portal('review-save', ['product_id' => $this->prod, 'rating' => 4, 'comment' => 'Solid'])->assertOk();
        $row = DB::table('product_reviews')->first();
        $this->assertSame([0, 1, '8801712345678'], [(int) $row->is_approved, (int) $row->is_verified, $row->customer_phone]);
        $this->portal('review-save', ['product_id' => $this->prod, 'rating' => 4])->assertStatus(422);
        $this->assertSame([], $this->portal('reviews')->json('to_review'));
    }
}
