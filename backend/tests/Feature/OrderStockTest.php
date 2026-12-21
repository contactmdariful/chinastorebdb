<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Stock leaves the warehouse on courier pickup; Trash orders that never went out can be deleted for good. */
class OrderStockTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;

    private string $prod;

    private string $variant;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->cust = (string) Str::uuid();
        $this->prod = (string) Str::uuid();
        $this->variant = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'Sebol', 'phone' => '01722442364', 'total_orders' => 3, 'cancelled_orders' => 1]);
        DB::table('products')->insert(['id' => $this->prod, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 2999]);
        // 8 left to sell: two orders below hold 2 units between them
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $this->prod, 'stock' => 8]);
    }

    private function staff(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(array $o = [], int $qty = 1): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'customer_id' => $this->cust, 'customer_name' => 'Sebol',
            'customer_phone' => '01722442364', 'customer_address' => 'Sylhet', 'status' => 'pending'], $o));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack',
            'product_price' => 2999, 'quantity' => $qty, 'total' => 2999 * $qty]);

        return $id;
    }

    private function stock(): int
    {
        return (int) DB::table('product_variants')->where('id', $this->variant)->value('stock');
    }

    public function test_cancel_before_pickup_gives_stock_back_once_and_pickup_marks_it_out(): void
    {
        $h = $this->staff('staff');
        $a = $this->order(['status' => 'confirmed'], 1);
        $b = $this->order(['status' => 'confirmed', 'consignment_id' => 'SF1', 'booking_status' => 'booked'], 1);
        $this->postJson('/rest/v1/rpc/admin_stock_held', [], $h)->assertExactJson([['variant_id' => $this->variant, 'held' => 2]]);

        // booked but not picked up: a cancel still gives the unit back, with a stock history row
        $this->patchJson("/rest/v1/orders?id=eq.$b", ['status' => 'cancelled'], $h)->assertNoContent();
        $this->assertSame(9, $this->stock());
        $this->assertNotNull(DB::table('orders')->where('id', $b)->value('stock_released_at'));
        $this->assertSame('order_cancelled', DB::table('stock_adjustments')->where('variant_id', $this->variant)->value('reason'));

        // courier pickup: nothing changes in stock (already off the sellable count), the unit is no longer held
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'shipped'], $h)->assertNoContent();
        $this->assertSame(9, $this->stock());
        $this->assertNotNull(DB::table('orders')->where('id', $a)->value('stock_out_at'));
        $this->postJson('/rest/v1/rpc/admin_stock_held', [], $h)->assertExactJson([]);

        // cancelled after pickup: no stock back here (receive-return does that)
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'cancelled'], $h)->assertNoContent();
        $this->assertSame(9, $this->stock());
    }

    public function test_incomplete_order_cancel_changes_no_stock(): void
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'customer_id' => $this->cust, 'customer_name' => 'S', 'customer_phone' => '01711111111',
            'customer_address' => 'x', 'status' => 'abandoned']);
        $this->patchJson("/rest/v1/orders?id=eq.$id", ['status' => 'cancelled'], $this->staff('staff'))->assertNoContent();
        $this->assertSame(8, $this->stock());
    }

    public function test_purge_rules_roles_and_stock(): void
    {
        $pending = $this->order(['is_deleted' => true], 2);                                                  // held: 2 back
        $cancelled = $this->order(['status' => 'cancelled', 'is_deleted' => true, 'stock_released_at' => now()]);
        $booked = $this->order(['status' => 'confirmed', 'consignment_id' => 'SF2', 'booking_status' => 'booked', 'is_deleted' => true]);
        $wentOut = $this->order(['status' => 'cancelled', 'is_deleted' => true, 'consignment_id' => 'SF3', 'stock_out_at' => now()]);
        $notTrash = $this->order(['status' => 'pending']);
        $paid = $this->order(['status' => 'cancelled', 'is_deleted' => true, 'stock_released_at' => now()]);
        DB::table('order_advance_payments')->insert(['id' => (string) Str::uuid(), 'order_id' => $paid, 'required_amount' => 100, 'verification_status' => 'verified']);
        $ids = [$pending, $cancelled, $booked, $wentOut, $notTrash, $paid];

        $this->postJson('/rest/v1/rpc/admin_purge_orders', ['_order_ids' => $ids], $this->staff('staff'))->assertStatus(403);
        $this->postJson('/rest/v1/rpc/admin_purge_orders', ['_order_ids' => $ids], $this->staff('support'))->assertStatus(403);

        $res = $this->postJson('/rest/v1/rpc/admin_purge_orders', ['_order_ids' => $ids], $this->staff('manager'))->assertOk()->json();
        $this->assertEqualsCanonicalizing([$pending, $cancelled], array_column($res['deleted'], 'id'));
        $reasons = array_column($res['skipped'], 'reason', 'id');
        $this->assertSame(['cancel_first', 'went_out', 'not_in_trash', 'has_payment'], [$reasons[$booked], $reasons[$wentOut], $reasons[$notTrash], $reasons[$paid]]);

        $this->assertSame(10, $this->stock());                                     // the pending order's 2 units came back
        $this->assertSame(0, DB::table('orders')->whereIn('id', [$pending, $cancelled])->count());
        $this->assertSame(0, DB::table('order_items')->whereIn('order_id', [$pending, $cancelled])->count());
        $this->assertSame(2, DB::table('activity_logs')->where('action', 'order_purged')->count());
        // customer history stays for fraud checks
        $this->assertSame([3, 1], array_values((array) DB::table('customers')->where('id', $this->cust)->first(['total_orders', 'cancelled_orders'])));

        // REST delete stays refused
        $this->deleteJson("/rest/v1/orders?id=eq.$notTrash", [], $this->staff('super_admin'))->assertStatus(403);
    }
}
