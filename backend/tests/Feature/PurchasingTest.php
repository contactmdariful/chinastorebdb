<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Suppliers, purchase orders, receiving (stock + average buying price) and what is owed. */
class PurchasingTest extends TestCase
{
    use RefreshDatabase;

    private string $product;

    private string $variant;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->product = (string) Str::uuid();
        $this->variant = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Stool', 'slug' => 'stool', 'price' => 1500, 'cost_price' => 800]);
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $this->product, 'stock' => 10]);
    }

    private function login(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$token];
    }

    private function api(array $h, array $body)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/purchasing', $body, $h);
    }

    private function supplier(array $h, string $name = 'Guangzhou Traders'): string
    {
        return $this->api($h, ['action' => 'supplier_save', 'name' => $name, 'phone' => '01700000000'])->assertOk()->json('id');
    }

    private function po(array $h, string $supplier, array $over = []): array
    {
        return $this->api($h, array_merge(['action' => 'purchase_save', 'supplier_id' => $supplier, 'ordered_at' => '2026-12-20', 'expected_at' => '2026-12-25', 'extra_cost' => 0,
            'items' => [['product_id' => $this->product, 'qty' => 10, 'unit_cost' => 1000]]], $over))->assertOk()->json();
    }

    public function test_only_admins_or_accounting_staff_can_use_it(): void
    {
        $this->api($this->login('staff'), ['action' => 'overview'])->assertStatus(403);
        $this->api($this->login('manager'), ['action' => 'overview'])->assertStatus(403);
        $this->api($this->login('admin'), ['action' => 'overview'])->assertOk()->assertJsonPath('due_total', 0);
        $this->app['auth']->forgetGuards();
        $this->postJson('/functions/v1/purchasing', ['action' => 'overview'])->assertStatus(401);
    }

    public function test_receiving_adds_stock_once_and_moves_the_average_cost_with_extra_costs_shared(): void
    {
        $h = $this->login('admin');
        $s = $this->supplier($h);
        // 10 more at 1000 + 200 freight: landed 1020. In stock 10 at 800 -> (10*800 + 10*1020) / 20 = 910.
        $po = $this->po($h, $s, ['extra_cost' => 200]);
        $this->assertSame(1, $po['po_number']);
        $this->assertSame(10, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'), 'ordering changes nothing yet');

        $this->api($h, ['action' => 'purchase_receive', 'id' => $po['id']])->assertOk()->assertJsonPath('items.0.landed', 1020)->assertJsonPath('items.0.avg', 910);
        $this->assertSame(20, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
        $this->assertEquals(910, DB::table('products')->where('id', $this->product)->value('cost_price'));
        $log = DB::table('stock_adjustments')->where('variant_id', $this->variant)->first();
        $this->assertSame('purchase_received', $log->reason);
        $this->assertSame('PO #1', $log->notes);
        $this->assertEquals(800, DB::table('purchase_items')->where('purchase_id', $po['id'])->value('prev_avg_cost'));

        // A second receive, a cancel and an edit are all refused: stock cannot be added twice.
        $this->api($h, ['action' => 'purchase_receive', 'id' => $po['id']])->assertStatus(422);
        $this->api($h, ['action' => 'purchase_cancel', 'id' => $po['id']])->assertStatus(422);
        $this->api($h, ['action' => 'purchase_save', 'id' => $po['id'], 'supplier_id' => $s, 'ordered_at' => '2026-12-21', 'items' => [['product_id' => $this->product, 'qty' => 1, 'unit_cost' => 1]]])->assertStatus(422);
        $this->assertSame(20, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));
    }

    public function test_an_empty_shelf_takes_the_new_price_and_a_product_without_a_price_too(): void
    {
        $h = $this->login('admin');
        DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 0]);
        $po = $this->po($h, $this->supplier($h));
        $this->api($h, ['action' => 'purchase_receive', 'id' => $po['id']])->assertOk();
        $this->assertEquals(1000, DB::table('products')->where('id', $this->product)->value('cost_price'));

        DB::table('products')->where('id', $this->product)->update(['cost_price' => null]);
        $po2 = $this->po($h, $this->supplier($h, 'Second'), ['items' => [['product_id' => $this->product, 'qty' => 5, 'unit_cost' => 1200]]]);
        $this->assertSame(2, $po2['po_number']);
        $this->api($h, ['action' => 'purchase_receive', 'id' => $po2['id']])->assertOk();
        $this->assertEquals(1200, DB::table('products')->where('id', $this->product)->value('cost_price'));
    }

    public function test_cancelled_orders_do_nothing_and_orders_are_checked(): void
    {
        $h = $this->login('admin');
        $s = $this->supplier($h);
        $po = $this->po($h, $s);
        $this->api($h, ['action' => 'purchase_cancel', 'id' => $po['id']])->assertOk();
        $this->api($h, ['action' => 'purchase_receive', 'id' => $po['id']])->assertStatus(422);
        $this->assertSame(10, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock'));

        $bad = fn (array $over) => $this->api($h, array_merge(['action' => 'purchase_save', 'supplier_id' => $s, 'ordered_at' => '2026-12-20', 'items' => [['product_id' => $this->product, 'qty' => 1, 'unit_cost' => 5]]], $over));
        $bad(['items' => []])->assertStatus(422);
        $bad(['items' => [['product_id' => $this->product, 'qty' => 0, 'unit_cost' => 5]]])->assertStatus(422);
        $bad(['items' => [['product_id' => $this->product, 'qty' => 1.5, 'unit_cost' => 5]]])->assertStatus(422);
        $bad(['items' => [['product_id' => $this->product, 'qty' => 1, 'unit_cost' => -1]]])->assertStatus(422);
        $bad(['items' => [['product_id' => (string) Str::uuid(), 'qty' => 1, 'unit_cost' => 5]]])->assertStatus(422);
        $bad(['items' => [['product_id' => $this->product, 'qty' => 1, 'unit_cost' => 5], ['product_id' => $this->product, 'qty' => 2, 'unit_cost' => 5]]])->assertStatus(422);
        $bad(['supplier_id' => (string) Str::uuid()])->assertStatus(422);
        $bad(['ordered_at' => '2026-02-30'])->assertStatus(422);
        $bad(['extra_cost' => 'abc'])->assertStatus(422);
        $this->assertSame(1, DB::table('purchase_orders')->count());
    }

    public function test_payments_and_what_is_owed(): void
    {
        $h = $this->login('admin');
        $s = $this->supplier($h);
        $po = $this->po($h, $s, ['extra_cost' => 500]); // total 10,500
        $over = $this->api($h, ['action' => 'overview'])->assertOk()->json();
        $this->assertSame(0.0, (float) $over['due_total'], 'nothing is owed until the goods arrive');
        $this->assertTrue($over['orders'][0]['late'], 'expected 25 Dec and still not received');

        $this->api($h, ['action' => 'purchase_receive', 'id' => $po['id']])->assertOk();
        $this->api($h, ['action' => 'payment_add', 'supplier_id' => $s, 'purchase_id' => $po['id'], 'amount' => 4000, 'paid_at' => '2026-12-26', 'method' => 'bKash'])->assertOk();
        $over = $this->api($h, ['action' => 'overview'])->json();
        $this->assertEquals(10500, $over['suppliers'][0]['received_total']);
        $this->assertEquals(6500, $over['suppliers'][0]['due']);
        $this->assertEquals(6500, $over['due_total']);
        $this->assertEquals(4000, $over['orders'][0]['paid']);
        $this->assertFalse($over['orders'][0]['late']);

        $one = $this->api($h, ['action' => 'purchase', 'id' => $po['id']])->assertOk()->json();
        $this->assertEquals(10500, $one['total']);
        $this->assertCount(1, $one['payments']);
        $this->assertCount(1, $one['items']);

        // Payment checks: amount must be positive and the order must be this supplier's.
        $other = $this->supplier($h, 'Other');
        $this->api($h, ['action' => 'payment_add', 'supplier_id' => $s, 'amount' => 0])->assertStatus(422);
        $this->api($h, ['action' => 'payment_add', 'supplier_id' => $other, 'purchase_id' => $po['id'], 'amount' => 10])->assertStatus(422);
        $this->api($h, ['action' => 'payment_add', 'supplier_id' => $s, 'amount' => 6500])->assertOk();
        $this->assertEquals(0, $this->api($h, ['action' => 'overview'])->json('due_total'));
    }
}
