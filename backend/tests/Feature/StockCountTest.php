<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Stock count: counted quantities become stock changes, in one go, on fresh numbers only. */
class StockCountTest extends TestCase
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
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Stool', 'slug' => 'stool', 'price' => 1500]);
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

        return ['apikey' => 'pk', 'Authorization' => 'Bearer '.$token];
    }

    private function apply(array $h, array $lines, string $note = '')
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/rest/v1/rpc/admin_stock_count_apply', ['_lines' => $lines, '_note' => $note], $h);
    }

    private function stock(): int
    {
        return (int) DB::table('product_variants')->where('id', $this->variant)->value('stock');
    }

    public function test_only_admin_roles_can_apply_a_count(): void
    {
        $this->apply($this->login('staff'), [['variant_id' => $this->variant, 'counted' => 3, 'expected' => 10]])->assertStatus(403);
        $this->assertSame(10, $this->stock());
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/admin_stock_count_apply', ['_lines' => []], ['apikey' => 'pk'])->assertStatus(401);
        $this->apply($this->login('manager'), [['variant_id' => $this->variant, 'counted' => 7, 'expected' => 10]])->assertOk();
        $this->assertSame(7, $this->stock());
    }

    public function test_differences_are_written_and_logged_and_equal_counts_change_nothing(): void
    {
        $h = $this->login('admin');
        $other = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $other, 'product_id' => $this->product, 'stock' => 4]);
        $r = $this->apply($h, [['variant_id' => $this->variant, 'counted' => 12, 'expected' => 10], ['variant_id' => $other, 'counted' => 4, 'expected' => 4]], 'Dec shelf check')->assertOk()->json();
        $this->assertSame([['variant_id' => $this->variant, 'change' => 2]], $r['applied']);
        $this->assertSame(12, $this->stock());
        $this->assertSame(4, (int) DB::table('product_variants')->where('id', $other)->value('stock'));
        $log = DB::table('stock_adjustments')->where('variant_id', $this->variant)->first();
        $this->assertSame('stock_count', $log->reason);
        $this->assertSame('Stock count: Dec shelf check', $log->notes);
        $this->assertSame(1, DB::table('stock_adjustments')->count());
    }

    public function test_a_line_whose_stock_moved_since_the_screen_was_loaded_is_skipped(): void
    {
        $h = $this->login('admin');
        DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 8]);
        $r = $this->apply($h, [['variant_id' => $this->variant, 'counted' => 12, 'expected' => 10]])->assertOk()->json();
        $this->assertSame([], $r['applied']);
        $this->assertSame([['variant_id' => $this->variant, 'reason' => 'changed', 'now' => 8]], $r['skipped']);
        $this->assertSame(8, $this->stock());
    }

    public function test_units_held_for_orders_count_as_on_the_shelf(): void
    {
        $h = $this->login('admin');
        $order = (string) Str::uuid();
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'Rafi', 'phone' => '8801733333333']);
        DB::table('orders')->insert(['id' => $order, 'customer_id' => $cust, 'order_number' => '9100', 'status' => 'pending', 'customer_name' => 'Rafi', 'customer_phone' => '8801733333333',
            'customer_address' => 'Dhaka', 'subtotal' => 3000, 'shipping_cost' => 60, 'total' => 3060, 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $order, 'product_id' => $this->product, 'product_name' => 'Stool', 'quantity' => 2, 'product_price' => 1500, 'total' => 3000]);
        // Shelf has 10 sellable + 2 promised = 12 on hand. Counting 12 changes nothing; counting 11 takes one off the sellable stock.
        $this->apply($h, [['variant_id' => $this->variant, 'counted' => 12, 'expected' => 12]])->assertOk()->assertJsonPath('applied', []);
        $this->assertSame(10, $this->stock());
        $this->apply($h, [['variant_id' => $this->variant, 'counted' => 11, 'expected' => 12]])->assertOk()->assertJsonPath('applied.0.change', -1);
        $this->assertSame(9, $this->stock());
        // A count lower than what orders hold never goes below zero.
        $this->apply($h, [['variant_id' => $this->variant, 'counted' => 0, 'expected' => 11]])->assertOk();
        $this->assertSame(0, $this->stock());
    }

    public function test_bad_lines_are_refused_and_nothing_is_applied(): void
    {
        $h = $this->login('admin');
        $bad = fn (array $line) => $this->apply($h, [['variant_id' => $this->variant, 'counted' => 5, 'expected' => 10], $line]);
        $bad(['variant_id' => $this->variant, 'counted' => 1, 'expected' => 10])->assertStatus(400); // listed twice
        $bad(['variant_id' => 'nope', 'counted' => 1, 'expected' => 1])->assertStatus(400);
        $bad(['variant_id' => (string) Str::uuid(), 'counted' => -1, 'expected' => 1])->assertStatus(400);
        $bad(['variant_id' => (string) Str::uuid(), 'counted' => 1.5, 'expected' => 1])->assertStatus(400);
        $this->assertSame(10, $this->stock(), 'a bad line stops the whole count');
        $this->apply($h, [])->assertStatus(400);
    }
}
