<?php

namespace Tests\Feature;

use App\Support\Db\Rows;
use App\Support\Meta\ReturningCustomer;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Returning customers: counts from the real orders (both phone formats), the admin lookup and the checkout prefill. */
class CustomerLookupTest extends TestCase
{
    use RefreshDatabase;

    private string $customer;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        $this->customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->customer, 'name' => 'Rahim', 'phone' => '01712345678']);
    }

    private function staff(): array
    {
        $id = (string) Str::uuid();
        $email = 'st-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'staff']);
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(string $phone, string $status, string $address, ?string $at = null): string
    {
        return Rows::insert('orders', ['customer_id' => $this->customer, 'customer_name' => 'Rahim Uddin', 'customer_phone' => $phone,
            'customer_address' => $address, 'shipping_zone' => 'outside_dhaka', 'subtotal' => 500, 'shipping_cost' => 120, 'total' => 620,
            'status' => $status] + ($at ? ['created_at' => $at] : []) + ($status === 'abandoned' ? ['order_number' => null] : []))['id'];
    }

    public function test_lookup_and_history_count_both_phone_formats_and_skip_incomplete_orders(): void
    {
        $this->order('8801712345678', 'delivered', 'Old address, সিলেট', now()->subDays(20));
        $this->order('01712345678', 'returned', 'Zindabazar, Sylhet', now()->subDays(5));
        $current = $this->order('01712345678', 'pending', 'Zindabazar, Sylhet');
        $this->order('01799999999', 'abandoned', 'x');
        $h = $this->staff();

        $this->postJson('/functions/v1/customer-lookup', ['action' => 'lookup', 'phone' => '01712345678'])->assertStatus(401);
        $r = $this->withHeaders($h)->postJson('/functions/v1/customer-lookup', ['action' => 'lookup', 'phone' => '+8801712345678', 'exclude_id' => $current])->assertOk();
        $this->assertSame(['found' => true, 'name' => 'Rahim Uddin', 'address' => 'Zindabazar, Sylhet', 'shipping_zone' => 'outside_dhaka'],
            array_intersect_key($r->json(), array_flip(['found', 'name', 'address', 'shipping_zone'])));
        $this->assertSame(['orders' => 2, 'delivered' => 1, 'failed' => 1], array_intersect_key($r->json('counts'), array_flip(['orders', 'delivered', 'failed'])));
        $this->assertCount(2, $r->json('recent'));

        $hist = $this->withHeaders($h)->postJson('/functions/v1/customer-lookup', ['action' => 'history', 'phones' => ['01712345678', '01799999999', 'bad']])->assertOk()->json('history');
        $this->assertSame(3, $hist['1712345678']['orders']); // the incomplete one and the other phone have no real orders
        $this->assertArrayNotHasKey('1799999999', $hist);
    }

    public function test_stats_give_counts_spent_and_last_order_per_phone(): void
    {
        $this->order('8801712345678', 'delivered', 'a', now()->subDays(9));
        $this->order('01712345678', 'delivered', 'a', now()->subDays(3));
        $this->order('01712345678', 'cancelled', 'a', now()->subDay());
        $this->order('01712345678', 'abandoned', 'a');
        $s = $this->withHeaders($this->staff())->postJson('/functions/v1/customer-lookup', ['action' => 'stats'])->assertOk()->json('stats.1712345678');
        $this->assertSame([3, 2, 1], [$s['orders'], $s['delivered'], $s['failed']]);
        $this->assertEquals(1240, $s['spent']);
        $this->assertNotNull($s['last_order_at']);
    }

    public function test_checkout_prefill_only_on_the_browser_that_ordered_with_that_number(): void
    {
        $this->order('8801712345678', 'delivered', 'House 5, Road 2, Mirpur, Dhaka');
        $body = ['action' => 'returning-prefill', 'phone' => '01712345678'];
        // A stranger (no cookie) typing the number learns nothing.
        $this->postJson('/functions/v1/customer-auth', $body)->assertOk()->assertExactJson(['found' => false]);
        $cookie = ReturningCustomer::cookie($this->customer, 'chinastorebdb.com')->getValue();
        $this->withCredentials()->withUnencryptedCookie('zb_cid', $cookie)->postJson('/functions/v1/customer-auth', $body)
            ->assertOk()->assertExactJson(['found' => true, 'name' => 'Rahim Uddin', 'address' => 'House 5, Road 2, Mirpur, Dhaka', 'shipping_zone' => 'outside_dhaka']);
        // The same browser typing someone else's number: nothing.
        $this->withCredentials()->withUnencryptedCookie('zb_cid', $cookie)->postJson('/functions/v1/customer-auth', ['action' => 'returning-prefill', 'phone' => '01811111111'])
            ->assertOk()->assertExactJson(['found' => false]);
        // A forged cookie: nothing.
        $this->withCredentials()->withUnencryptedCookie('zb_cid', $this->customer.'.'.str_repeat('0', 32))->postJson('/functions/v1/customer-auth', $body)
            ->assertOk()->assertExactJson(['found' => false]);
    }
}
