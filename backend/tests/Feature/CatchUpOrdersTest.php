<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The "old site" is a second database with the same tables standing in for Supabase. */
class CatchUpOrdersTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        $default = config('database.default');
        DB::statement('CREATE DATABASE IF NOT EXISTS zabely_src');
        config(['database.connections.supabase' => array_merge(config("database.connections.$default"), ['database' => 'zabely_src'])]);
        DB::purge('supabase');
        Artisan::call('migrate:fresh', ['--database' => 'supabase', '--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::connection('supabase')->disconnect();
        DB::statement('DROP DATABASE IF EXISTS zabely_src');
        parent::tearDown();
    }

    public function test_orders_from_the_old_site_after_the_copy_are_brought_over_once(): void
    {
        $src = DB::connection('supabase');
        $both = fn (string $t, array $row) => [DB::table($t)->insert($row), $src->table($t)->insert($row)];
        $p = (string) Str::uuid();
        $red = (string) Str::uuid();
        $vRed = (string) Str::uuid();
        $vPlain = (string) Str::uuid();
        $both('products', ['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 1000]);
        $both('colors', ['id' => $red, 'name' => 'Red']);
        $both('product_variants', ['id' => $vRed, 'product_id' => $p, 'color_id' => $red, 'stock' => 5, 'created_at' => '2026-11-01 00:00:00']);
        $both('product_variants', ['id' => $vPlain, 'product_id' => $p, 'color_id' => null, 'stock' => 1, 'created_at' => '2026-11-02 00:00:00']);
        $known = (string) Str::uuid();
        $both('customers', ['id' => $known, 'name' => 'Known', 'phone' => '01700000001']);
        $old = (string) Str::uuid();
        $both('orders', ['id' => $old, 'order_number' => '300', 'customer_id' => $known, 'customer_name' => 'Known', 'customer_phone' => '01700000001',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'total' => 1000, 'created_at' => '2026-11-30 09:00:00']);
        DB::table('sequences')->insert(['name' => 'order_number', 'value' => 350]); // copy took 300, gap 50

        // After the copy (10:00 UTC) the old site takes two orders, one from a new customer
        $newCust = (string) Str::uuid();
        $src->table('customers')->insert(['id' => $newCust, 'name' => 'Nadia', 'phone' => '01800000002']);
        $o1 = (string) Str::uuid();
        $o2 = (string) Str::uuid();
        $src->table('orders')->insert([
            ['id' => $o1, 'order_number' => '301', 'customer_id' => $newCust, 'customer_name' => 'Nadia', 'customer_phone' => '01800000002',
                'customer_address' => 'Sylhet', 'status' => 'pending', 'total' => 2000, 'created_at' => '2026-11-30 10:05:00'],
            ['id' => $o2, 'order_number' => '302', 'customer_id' => $known, 'customer_name' => 'Known', 'customer_phone' => '01700000001',
                'customer_address' => 'Dhaka', 'status' => 'pending', 'total' => 1000, 'created_at' => '2026-11-30 10:20:00'],
        ]);
        $src->table('order_items')->insert([
            ['id' => (string) Str::uuid(), 'order_id' => $o1, 'product_id' => $p, 'product_name' => 'Rack', 'product_price' => 1000, 'size' => '', 'color' => 'red', 'quantity' => 2, 'total' => 2000],
            ['id' => (string) Str::uuid(), 'order_id' => $o2, 'product_id' => $p, 'product_name' => 'Rack', 'product_price' => 1000, 'size' => '', 'color' => null, 'quantity' => 3, 'total' => 3000],
        ]);
        $src->table('order_sms_jobs')->insert(['id' => (string) Str::uuid(), 'order_id' => $o1, 'order_status' => 'pending', 'due_at' => '2026-11-30 10:06:00']);

        $this->artisan('zabely:catch-up-orders', ['--since' => '2026-11-30T16:00:00+06:00'])
            ->expectsOutputToContain('copied 2 order(s): #301, #302')->assertSuccessful();

        $this->assertSame(['300', '301', '302'], DB::table('orders')->orderBy('order_number')->pluck('order_number')->all());
        $this->assertSame('Nadia', DB::table('customers')->where('id', $newCust)->value('name'));
        $this->assertSame(2, DB::table('order_items')->whereIn('order_id', [$o1, $o2])->count());
        $this->assertSame(0, DB::table('order_sms_jobs')->count(), 'the old site already sent its SMS');
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $vRed)->value('stock'));
        $this->assertSame(0, (int) DB::table('product_variants')->where('id', $vPlain)->value('stock'), 'never below zero');
        $this->assertSame(350, (int) DB::table('sequences')->where('name', 'order_number')->value('value'));

        // Running again copies nothing and takes no more stock
        $this->artisan('zabely:catch-up-orders', ['--since' => '2026-11-30T10:00:00Z'])->expectsOutputToContain('no new orders')->assertSuccessful();
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $vRed)->value('stock'));

        // The old site somehow passes our sequence: new numbers stay ahead
        $src->table('orders')->insert(['id' => (string) Str::uuid(), 'order_number' => '400', 'customer_id' => $known, 'customer_name' => 'X', 'customer_phone' => '01900000003',
            'customer_address' => 'X', 'status' => 'pending', 'total' => 1, 'created_at' => '2026-11-30 11:00:00']);
        $this->artisan('zabely:catch-up-orders', ['--since' => '2026-11-30T10:00:00Z'])->assertSuccessful();
        $this->assertSame(400, (int) DB::table('sequences')->where('name', 'order_number')->value('value'));
    }
}
