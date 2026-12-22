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
        // the warehouse count never changed, so there is no history row
        $this->assertSame(0, DB::table('stock_adjustments')->count());

        // courier pickup: nothing changes in stock (already off the sellable count), the unit is no longer held
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'shipped'], $h)->assertNoContent();
        $this->assertSame(9, $this->stock());
        $this->assertNotNull(DB::table('orders')->where('id', $a)->value('stock_out_at'));
        $this->postJson('/rest/v1/rpc/admin_stock_held', [], $h)->assertExactJson([]);

        // cancelled after pickup: no stock back here (receive-return does that)
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'cancelled'], $h)->assertNoContent();
        $this->assertSame(9, $this->stock());
    }

    public function test_shipping_is_the_only_thing_that_lowers_warehouse_stock(): void
    {
        $h = $this->staff('staff');
        $a = $this->order(['status' => 'pending'], 2); // 8 to sell + 2 reserved = 10 in the warehouse
        $row = fn () => $this->postJson('/rest/v1/rpc/admin_inventory', [], $h)->assertOk()->json('variants.0');

        foreach (['pending', 'confirmed'] as $status) {
            DB::table('orders')->where('id', $a)->update(['status' => $status]);
            $this->assertSame([10, 2, 8], [$row()['on_hand'], $row()['reserved'], $row()['available']]);
        }
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'shipped'], $h)->assertNoContent();
        $this->assertSame([8, 0, 8, 2], [$row()['on_hand'], $row()['reserved'], $row()['available'], $row()['in_courier']]);

        // returned: nothing moves until the parcel is received
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['status' => 'returned'], $h)->assertNoContent();
        $this->assertSame([8, 2], [$row()['on_hand'], $row()['returning']]);
        $item = DB::table('order_items')->where('order_id', $a)->value('id');
        $this->postJson('/rest/v1/rpc/staff_receive_return', ['_order_id' => $a, '_items' => [['order_item_id' => $item, 'good_qty' => 1, 'damaged_qty' => 1]]], $h)->assertOk();
        $this->assertSame([9, 0, 1], [$row()['on_hand'], $row()['returning'], $row()['damaged']]);
        $moves = $this->postJson('/rest/v1/rpc/admin_stock_movements', ['_variant_id' => $this->variant], $h)->assertOk()->json();
        $this->assertEqualsCanonicalizing([['shipped', -2], ['returned', 1]], array_map(fn ($m) => [$m['reason'], $m['adjustment']], $moves));
    }

    public function test_adjust_counts_warehouse_units_and_trash_frees_the_reservation(): void
    {
        $h = $this->staff('staff');
        $a = $this->order(['status' => 'confirmed'], 2);
        $adjust = fn (string $mode, int $qty) => $this->postJson('/rest/v1/rpc/admin_adjust_stock',
            ['_variant_id' => $this->variant, '_mode' => $mode, '_quantity' => $qty, '_reason' => 'correction'], $h);

        $adjust('set', 20)->assertOk()->assertJson(['on_hand' => 20, 'change' => 10]);
        $this->assertSame(18, $this->stock());
        $adjust('subtract', 21)->assertStatus(400);
        $adjust('add', 5)->assertOk()->assertJson(['on_hand' => 25]);

        $this->patchJson("/rest/v1/orders?id=eq.$a", ['is_deleted' => true], $h)->assertNoContent();
        $this->assertSame(25, $this->stock());
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['is_deleted' => false], $h)->assertNoContent();
        $this->assertSame(23, $this->stock());
        $this->assertNull(DB::table('orders')->where('id', $a)->value('stock_released_at'));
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

    public function test_staff_orders_and_added_items_never_exceed_stock(): void
    {
        $h = $this->staff('staff');
        $big = $this->order(['stock_released_at' => now()], 9); // only 8 left
        $this->postJson('/rest/v1/rpc/admin_reserve_order_stock', ['_order_id' => $big], $h)->assertStatus(400);
        $this->assertSame(8, $this->stock());

        $ok = $this->order(['stock_released_at' => now()], 3);
        $this->postJson('/rest/v1/rpc/admin_reserve_order_stock', ['_order_id' => $ok], $h)->assertOk();
        $this->postJson('/rest/v1/rpc/admin_reserve_order_stock', ['_order_id' => $ok], $h)->assertStatus(400); // once only
        $this->assertSame(5, $this->stock());

        $this->postJson('/rest/v1/rpc/admin_add_order_item', ['_order_id' => $ok, '_product_id' => $this->prod, '_quantity' => 6], $h)->assertStatus(400);
        $this->postJson('/rest/v1/rpc/admin_add_order_item', ['_order_id' => $ok, '_product_id' => $this->prod, '_quantity' => 2], $h)->assertOk();
        $this->assertSame(3, $this->stock());

        $list = $this->postJson('/rest/v1/rpc/admin_stock_orders', ['_variant_id' => $this->variant, '_kind' => 'pending'], $h)->assertOk()->json();
        $this->assertSame([[$ok, 5]], array_map(fn ($o) => [$o['order_id'], $o['quantity']], $list));
    }

    public function test_restore_is_refused_when_stock_is_gone_and_delivered_never_returns(): void
    {
        $h = $this->staff('staff');
        $a = $this->order(['status' => 'confirmed'], 2);
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['is_deleted' => true], $h)->assertNoContent();
        DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 1]);
        $this->patchJson("/rest/v1/orders?id=eq.$a", ['is_deleted' => false], $h)->assertStatus(400);
        $this->assertSame(1, $this->stock());

        $d = $this->order(['status' => 'delivered', 'stock_out_at' => now()]);
        $this->patchJson("/rest/v1/orders?id=eq.$d", ['status' => 'returned'], $h)->assertStatus(400);
    }
}
