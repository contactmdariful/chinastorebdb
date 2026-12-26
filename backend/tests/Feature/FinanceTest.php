<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Profit counted on delivery with real courier charges; courier statement import; webhook charges. */
class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;

    private string $prod;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->cust = (string) Str::uuid();
        $this->prod = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'A', 'phone' => '01722442364']);
        DB::table('products')->insert(['id' => $this->prod, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 2999, 'cost_price' => 2200, 'extra_cost' => 150]);
    }

    private function admin(): array
    {
        $id = (string) Str::uuid();
        $email = 'fin-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'super_admin']);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(array $o, int $qty = 1): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'customer_id' => $this->cust, 'customer_name' => 'A', 'customer_phone' => '01722442364',
            'customer_address' => 'Khulna', 'status' => 'pending', 'subtotal' => 2999 * $qty, 'shipping_cost' => 0, 'total' => 2999 * $qty,
            'shipping_zone' => 'outside_dhaka'], $o));
        // Through the hook: cost and extra cost come from the product.
        \App\Support\Db\Rows::insert('order_items', ['order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 2999,
            'quantity' => $qty, 'total' => 2999 * $qty]);

        return $id;
    }

    public function test_items_keep_cost_and_extra_cost_and_delivery_sets_delivered_at(): void
    {
        $id = $this->order(['status' => 'shipped']);
        $item = DB::table('order_items')->where('order_id', $id)->first();
        $this->assertSame(['2200.00', '150.00'], [(string) $item->cost_price, (string) $item->extra_cost]);
        $old = (array) DB::table('orders')->where('id', $id)->first();
        \App\Support\Db\Rows::updateOne('orders', $old, ['status' => 'delivered']);
        $this->assertNotNull(DB::table('orders')->where('id', $id)->value('delivered_at'));
    }

    public function test_report_counts_only_delivered_with_real_charges_and_returns_as_loss(): void
    {
        $today = now('Asia/Dhaka')->toDateString();
        $now = now('UTC')->format('Y-m-d H:i:s');
        // Free delivery, courier took 175 (statement), COD 1% = 29.99.
        $this->order(['status' => 'delivered', 'delivered_at' => $now, 'courier_charge' => 175, 'cod_charge' => 29.99, 'courier_charge_source' => 'statement']);
        // Customer paid 130, courier charge unknown → estimate 175 outside Dhaka, COD 1% of 3129.
        $this->order(['status' => 'delivered', 'delivered_at' => $now, 'shipping_cost' => 130, 'total' => 3129]);
        // Returned: courier charge 175 lost + extra cost 150.
        $this->order(['status' => 'returned', 'courier_charge' => 175, 'updated_at' => $now]);
        // Still on the way: not earned.
        $this->order(['status' => 'shipped']);
        $this->order(['status' => 'confirmed']);
        $this->order(['status' => 'pending']);

        $r = $this->postJson('/rest/v1/rpc/admin_finance_report', ['_from' => $today, '_to' => $today], $this->admin())->assertOk()->json();
        $this->assertSame(2, $r['delivered_orders']);
        $this->assertEquals(5998, $r['sales']);
        $this->assertEquals(130, $r['customer_shipping']);
        $this->assertEquals(4400, $r['goods_cost']);
        $this->assertEquals(300, $r['extra_cost']);
        $this->assertEquals(350, $r['courier_charge']);
        $this->assertEquals(220, $r['delivery_gap']);
        $this->assertEquals(round(29.99 + 29.54, 2), $r['cod_charge']);
        // 2999−2200−150−175−29.99 = 444.01 ; 2999+130−2200−150−175−29.54 (1% of 3129−175) = 574.46
        $this->assertEquals(1018.47, $r['order_profit']);
        $this->assertSame(1, $r['returned_orders']);
        $this->assertEquals(-325, $r['return_loss']);
        $this->assertEquals(693.47, $r['net_profit']);
        $this->assertSame(1, $r['estimated_courier_orders']);
        $this->assertSame(2, $r['pipeline_orders']);
        $this->assertEquals(5998, $r['pipeline_value']);
    }

    public function test_ad_spend_is_taken_off_net_profit_and_series_buckets_by_day_week_month(): void
    {
        $today = now('Asia/Dhaka')->toDateString();
        $now = now('UTC')->format('Y-m-d H:i:s');
        $this->order(['status' => 'delivered', 'delivered_at' => $now, 'courier_charge' => 175, 'cod_charge' => 29.99]);
        $this->order(['status' => 'returned', 'courier_charge' => 175, 'updated_at' => $now]);
        $this->order(['status' => 'pending']);
        DB::table('ad_report_settings')->insert([['key' => 'currency', 'value' => 'USD'], ['key' => 'fx_rate', 'value' => '100']]);
        DB::table('ad_spend_daily')->insert(['day' => $today, 'ad_id' => '1', 'spend' => 3, 'currency' => 'USD']);
        DB::table('expenses')->insert(['id' => (string) Str::uuid(), 'amount' => 50, 'expense_date' => $today]);

        $r = $this->postJson('/rest/v1/rpc/admin_finance_report', ['_from' => $today, '_to' => $today], $this->admin())->assertOk()->json();
        $this->assertEquals(300, $r['ad_spend']);
        $this->assertEquals(0, $r['ad_spend_unconverted']);
        // 2999−2200−150−175−29.99 = 444.01 ; return −325 ; expenses −50 ; ads −300
        $this->assertEquals(-230.99, $r['net_profit']);

        foreach (['day', 'week', 'month'] as $by) {
            $s = $this->postJson('/rest/v1/rpc/admin_finance_series', ['_from' => $today, '_to' => $today, '_by' => $by], $this->admin())->assertOk()->json();
            $this->assertSame($by, $s['by']);
            $this->assertEquals(300, $s['total']['ad_spend']);
            $this->assertEquals(-230.99, $s['total']['net_profit']);
            $this->assertSame(3, $s['total']['orders_placed']);
            $this->assertSame(1, $s['total']['delivered']);
            $this->assertSame(1, $s['total']['returned']);
            $this->assertCount(1, array_filter($s['rows'], fn ($row) => $row['in_progress']));
            $this->assertEquals(-230.99, array_sum(array_column($s['rows'], 'net_profit')));
        }
        $week = $this->postJson('/rest/v1/rpc/admin_finance_series', ['_from' => $today, '_to' => $today, '_by' => 'week'], $this->admin())->json('rows.0');
        $this->assertSame(6, \Carbon\CarbonImmutable::parse($week['start'])->dayOfWeek, 'weeks start on Saturday');
        $this->assertSame(5, \Carbon\CarbonImmutable::parse($week['end'])->dayOfWeek, 'weeks end on Friday');

        // Spend in dollars with no rate saved: not counted, and said so.
        DB::table('ad_report_settings')->where('key', 'fx_rate')->delete();
        $r = $this->postJson('/rest/v1/rpc/admin_finance_report', ['_from' => $today, '_to' => $today], $this->admin())->json();
        $this->assertEquals(0, $r['ad_spend']);
        $this->assertEquals(3, $r['ad_spend_unconverted']);
    }

    public function test_products_ads_courier_breakdowns_and_month_close(): void
    {
        $today = now('Asia/Dhaka')->toDateString();
        $now = now('UTC')->format('Y-m-d H:i:s');
        $this->order(['status' => 'delivered', 'delivered_at' => $now, 'courier_charge' => 175, 'cod_charge' => 29.99, 'ad_id' => 'AD1']);
        $this->order(['status' => 'returned', 'courier_charge' => 175, 'updated_at' => $now, 'ad_id' => 'AD1']);
        $this->order(['status' => 'pending']);
        DB::table('ad_report_settings')->insert([['key' => 'currency', 'value' => 'BDT']]);
        DB::table('ad_spend_daily')->insert(['day' => $today, 'ad_id' => 'AD1', 'ad_name' => 'Video 1', 'campaign_name' => 'Camp', 'spend' => 100, 'currency' => 'BDT']);
        $h = $this->admin();
        $call = fn (string $kind) => $this->postJson('/rest/v1/rpc/admin_finance_breakdown', ['_from' => $today, '_to' => $today, '_kind' => $kind], $h)->assertOk()->json();

        $p = $call('products')['rows'];
        $this->assertCount(1, $p);
        $this->assertSame(1, $p[0]['units']);
        $this->assertEquals(2999 - 2200 - 150, $p[0]['gross_profit']);
        $this->assertSame(1, $p[0]['returned_units']);

        $ads = collect($call('ads')['rows'])->keyBy('ad_id');
        $this->assertEquals(100, $ads['AD1']['spend']);
        $this->assertSame(1, $ads['AD1']['delivered']);
        $this->assertSame(1, $ads['AD1']['returned']);
        $this->assertEqualsWithDelta(19.01, $ads['AD1']['net_after_ads'], 0.001);
        $this->assertSame(1, $ads['']['placed'], 'orders without an ad id are one separate line');

        $c = $call('courier');
        $this->assertEquals(175, $c['courier_charges']);
        $this->assertNull($c['waiting'], 'no payouts read yet');
        $out = collect($c['zones'])->keyBy('zone')['outside_dhaka'];
        $this->assertSame(1, $out['delivered']);
        $this->assertSame(1, $out['returned']);

        $this->postJson('/rest/v1/rpc/admin_finance_breakdown', ['_kind' => 'nope'], $h)->assertStatus(400);
        // A month can be closed only when it is over; a past month keeps its numbers and can be reopened.
        $prev = now('Asia/Dhaka')->startOfMonth()->subMonth()->format('Y-m');
        $this->postJson('/rest/v1/rpc/admin_finance_close', ['_month' => substr($today, 0, 7)], $h)->assertStatus(400);
        $this->postJson('/rest/v1/rpc/admin_finance_close', ['_month' => $prev], $h)->assertOk()->assertJsonPath('closed', true);
        $list = $this->postJson('/rest/v1/rpc/admin_finance_closings', [], $h)->assertOk()->json();
        $this->assertSame($prev, $list[0]['month']);
        $this->assertSame($prev.'-01', $list[0]['snapshot']['from']);
        $this->assertSame(1, DB::table('activity_logs')->where('action', 'finance_month_closed')->count());
        $this->postJson('/rest/v1/rpc/admin_finance_close', ['_month' => $prev, '_reopen' => true], $h)->assertOk()->assertJsonPath('closed', false);
        $this->assertSame(0, DB::table('finance_closings')->count());
    }

    public function test_staff_can_type_the_courier_charge_and_customers_cannot_see_accounts(): void
    {
        $id = $this->order(['status' => 'delivered', 'delivered_at' => now('UTC')->format('Y-m-d H:i:s')]);
        $this->postJson('/rest/v1/rpc/staff_set_courier_charge', ['_order_id' => $id, '_courier_charge' => 190], $this->admin())
            ->assertOk()->assertJsonPath('courier_charge', 190.0)->assertJsonPath('courier_charge_source', 'manual');
        $this->postJson('/rest/v1/rpc/staff_set_courier_charge', ['_order_id' => $id, '_courier_charge' => -5], $this->admin())->assertStatus(400);
        $ship = $this->order(['status' => 'shipped']);
        $rows = collect($this->postJson('/rest/v1/rpc/admin_orders_finance', ['_order_ids' => [$id, $ship, 'x']], $this->admin())->assertOk()->json())->keyBy('id');
        $this->assertCount(2, $rows);
        $this->assertEquals(190, $rows[$id]['courier_charge']);
        $this->assertTrue($rows[$ship]['expected']);
        // 2999 − 2200 − 150 − 175 (estimate) − 1% of 2824
        $this->assertEquals(445.76, $rows[$ship]['profit']);
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/admin_finance_report', [], ['apikey' => 'pk'])->assertStatus(401);
        // extra_cost is staff-only like cost_price.
        $this->getJson('/rest/v1/products?select=*', ['apikey' => 'pk'])->assertOk()->assertJsonMissingPath('0.extra_cost')->assertJsonMissingPath('0.cost_price');
    }

    public function test_courier_statement_preview_and_apply(): void
    {
        $a = $this->order(['status' => 'delivered', 'consignment_id' => '320982074']);
        $b = $this->order(['status' => 'shipped', 'consignment_id' => '323188471']);
        $csv = "Created At,Order ID,Tracking Code,Invoice,Delivery Status,COD Amount,Shipping Charge,COD Charge,Payment Status,Delivery Time\n"
            ."2026-11-15,320982074,SFR1,$a,Delivered,2999,175,29.99,Paid,2026-11-28 01:23:07 pm\n"
            ."2026-11-20,323188471,SFR2,,Delivered,3300,195,33,Paid,2026-11-28 07:06:33 pm\n"
            ."2026-11-21,999999,SFR3,,Delivered,100,80,1,Paid,\n";
        $body = ['file_name' => '2026-12-01-payment-SFC-33571260.csv', 'file_base64' => base64_encode($csv)];
        $h = $this->admin();
        $p = $this->postJson('/functions/v1/courier-statement', $body + ['action' => 'preview'], $h)->assertOk()->json();
        $this->assertSame([3, 2, 'SFC-33571260'], [$p['rows'], $p['matched'], $p['payment_ref']]);
        $this->assertCount(1, $p['unmatched']);
        $this->assertNotNull(collect($p['orders'])->firstWhere('order_id', $b)['status_mismatch']);
        $this->assertNull(DB::table('orders')->where('id', $a)->value('courier_charge'));

        $this->postJson('/functions/v1/courier-statement', $body + ['action' => 'apply'], $h)->assertOk()->assertJsonPath('applied', 2);
        $o = DB::table('orders')->where('id', $a)->first();
        $this->assertSame(['175.00', '29.99', '2999.00', 'statement', 'SFC-33571260', 'delivered'],
            [(string) $o->courier_charge, (string) $o->cod_charge, (string) $o->cod_collected, $o->courier_charge_source, $o->courier_payment_ref, $o->status]);
        $this->assertNotNull($o->courier_paid_at);
        $this->assertStringStartsWith('2026-11-28 07:23:07', (string) $o->delivered_at);
        $this->assertSame('shipped', DB::table('orders')->where('id', $b)->value('status'));
    }

    public function test_statement_reads_an_xlsx_file(): void
    {
        $a = $this->order(['status' => 'delivered', 'consignment_id' => '325727078']);
        $zip = new \ZipArchive;
        $tmp = tempnam(sys_get_temp_dir(), 'x');
        $zip->open($tmp, \ZipArchive::OVERWRITE);
        $zip->addFromString('xl/sharedStrings.xml', '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<si><t>Order ID</t></si><si><t>Shipping Charge</t></si><si><t>COD Charge</t></si><si><t>COD Amount</t></si><si><t>Delivery Status</t></si><si><t>Delivered</t></si></sst>');
        $zip->addFromString('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            .'<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>'
            .'<row r="2"><c r="A2"><v>325727078</v></c><c r="B2"><v>175</v></c><c r="C2"><v>29.99</v></c><c r="D2"><v>2999</v></c><c r="E2" t="s"><v>5</v></c></row>'
            .'</sheetData></worksheet>');
        $zip->close();
        $body = ['action' => 'apply', 'file_name' => 'pay.xlsx', 'file_base64' => base64_encode(file_get_contents($tmp))];
        @unlink($tmp);
        $this->postJson('/functions/v1/courier-statement', $body, $this->admin())->assertOk()->assertJsonPath('applied', 1);
        $this->assertSame('175.00', (string) DB::table('orders')->where('id', $a)->value('courier_charge'));
    }

    public function test_steadfast_payouts_spread_real_charges_over_orders(): void
    {
        \Illuminate\Support\Facades\Http::preventStrayRequests();
        DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'K', 'api_secret' => 'S', 'is_active' => true]);
        $a = $this->order(['status' => 'delivered', 'consignment_id' => '1001', 'shipping_zone' => 'outside_dhaka']);
        $b = $this->order(['status' => 'delivered', 'consignment_id' => '1002', 'shipping_zone' => 'inside_dhaka']);
        $c = $this->order(['status' => 'returned', 'consignment_id' => '1003']);
        $w = $this->order(['status' => 'delivered', 'consignment_id' => '1004', 'courier_charge' => 195, 'courier_charge_source' => 'webhook']);
        $one = $this->order(['status' => 'delivered', 'consignment_id' => '2001']);
        $parcel = fn ($cid, $cod, $st) => ['consignment_id' => (int) $cid, 'invoice' => '', 'tracking_code' => 'T'.$cid, 'cod_amount' => $cod, 'status' => $st];
        \Illuminate\Support\Facades\Http::fake([
            'portal.packzy.com/api/v1/payments?page=1' => \Illuminate\Support\Facades\Http::response(['payments' => [
                ['payment_id' => 'SFC-1', 'status_label' => 'paid'], ['payment_id' => 'SFC-2', 'status_label' => 'paid']]]),
            'portal.packzy.com/api/v1/payments?page=2' => \Illuminate\Support\Facades\Http::response(['payments' => []]),
            'portal.packzy.com/api/v1/payments/SFC-1' => \Illuminate\Support\Facades\Http::response(['payment' => [
                'payment_id' => 'SFC-1', 'amount' => 8997, 'due_bills' => 700, 'charges' => 83, 'total' => 8214, 'status_label' => 'paid',
                'paid_at' => '2026-11-29 11:42:11', 'method' => 'Bkash', 'consignments' => [
                    $parcel('1001', 2999, 'delivered'), $parcel('1002', 2999, 'delivered'), $parcel('1003', 2999, 'cancelled'),
                    $parcel('1004', 2999, 'delivered'), $parcel('9999', 100, 'delivered')]]]),
            'portal.packzy.com/api/v1/payments/SFC-2' => \Illuminate\Support\Facades\Http::response(['payment' => [
                'payment_id' => 'SFC-2', 'amount' => 3499, 'due_bills' => 175, 'charges' => 33, 'total' => 3291, 'status_label' => 'paid',
                'paid_at' => '2026-11-25 10:27:40', 'consignments' => [$parcel('2001', 3499, 'delivered')]]]),
        ]);

        $s = $this->postJson('/functions/v1/courier-payments', [], $this->admin())->assertOk()->json();
        $this->assertSame([2, 2, 6, 5, 1], [$s['payments'], $s['fetched'], $s['parcels'], $s['orders_updated'], $s['unmatched']]);
        $o = fn ($id) => DB::table('orders')->where('id', $id)->first();
        // One-parcel payout: exact.
        $this->assertSame(['175.00', '33.00', '3499.00', 'payment', 'SFC-2'], [(string) $o($one)->courier_charge, (string) $o($one)->cod_charge,
            (string) $o($one)->cod_collected, $o($one)->courier_charge_source, $o($one)->courier_payment_ref]);
        $this->assertStringStartsWith('2026-11-25 04:27:40', (string) $o($one)->courier_paid_at);
        // Webhook charge kept; the other 505 spread by zone 175:155:175:175 (the last share goes to the unmatched parcel).
        $this->assertSame(['195.00', 'webhook'], [(string) $o($w)->courier_charge, $o($w)->courier_charge_source]);
        $charges = [(float) $o($a)->courier_charge, (float) $o($b)->courier_charge, (float) $o($c)->courier_charge];
        $this->assertEquals([130, 115, 130], $charges);
        $this->assertSame('0.00', (string) $o($c)->cod_collected);
        $this->assertSame('returned', $o($c)->status);
        $fees = DB::table('orders')->whereIn('id', [$a, $b, $c, $w])->sum('cod_charge');
        $this->assertGreaterThan(70, $fees);
        $this->assertLessThanOrEqual(83, $fees);
        $this->assertSame(2, DB::table('courier_payments')->count());

        // Second run: paid payouts are not fetched again.
        $this->assertSame(0, $this->postJson('/functions/v1/courier-payments', [], $this->admin())->json('fetched'));
        $list = $this->postJson('/rest/v1/rpc/admin_courier_payments', [], $this->admin())->assertOk()->json();
        $this->assertEquals(['SFC-1', 700], [$list[0]['payment_id'], $list[0]['due_bills']]);
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->postJson('/functions/v1/courier-payments', [], ['apikey' => 'pk'])->assertStatus(401);
    }

    public function test_staff_can_add_an_item_without_size(): void
    {
        $id = $this->order(['status' => 'pending']);
        $this->postJson('/rest/v1/order_items', ['order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack', 'product_price' => 2999,
            'size' => null, 'color' => null, 'quantity' => 1, 'total' => 2999], $this->admin() + ['Prefer' => 'return=representation'])->assertCreated();
        $this->assertSame(['', ''], DB::table('order_items')->where('order_id', $id)->pluck('size')->all());
    }

    public function test_staff_change_item_quantity_before_shipping_with_stock(): void
    {
        $variant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $variant, 'product_id' => $this->prod, 'stock' => 10]);
        $id = $this->order(['status' => 'pending'], 3);
        DB::table('orders')->where('id', $id)->update(['shipping_cost' => 60, 'total' => 9057]);
        $item = DB::table('order_items')->where('order_id', $id)->value('id');
        $h = $this->admin();
        $this->postJson('/rest/v1/rpc/admin_update_order_item_quantity', ['_order_id' => $id, '_item_key' => $item, '_quantity' => 1], $h)
            ->assertOk()->assertJsonPath('success', true);
        $this->assertSame([1, '2999.00'], [(int) DB::table('order_items')->where('id', $item)->value('quantity'), (string) DB::table('order_items')->where('id', $item)->value('total')]);
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame(['2999.00', '3059.00'], [(string) $o->subtotal, (string) $o->total]);
        $this->assertSame(12, (int) DB::table('product_variants')->where('id', $variant)->value('stock'));
        $this->postJson('/rest/v1/rpc/admin_update_order_item_quantity', ['_order_id' => $id, '_item_key' => $item, '_quantity' => 20], $h)->assertStatus(400);
        $this->postJson('/rest/v1/rpc/admin_update_order_item_quantity', ['_order_id' => $id, '_item_key' => $item, '_quantity' => 0], $h)->assertStatus(400);
        DB::table('orders')->where('id', $id)->update(['status' => 'shipped']);
        $this->postJson('/rest/v1/rpc/admin_update_order_item_quantity', ['_order_id' => $id, '_item_key' => $item, '_quantity' => 2], $h)->assertStatus(400);
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/admin_update_order_item_quantity', ['_order_id' => $id, '_item_key' => $item, '_quantity' => 2], ['apikey' => 'pk'])->assertStatus(400);
    }

    public function test_admin_can_undo_a_delivery_marked_by_mistake(): void
    {
        $id = $this->order(['status' => 'shipped', 'consignment_id' => '777', 'payment_status' => 'pending']);
        $h = $this->admin();
        $this->patchJson('/rest/v1/orders?id=eq.'.$id, ['status' => 'delivered'], $h)->assertSuccessful();
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame(['delivered', 'paid'], [$o->status, $o->payment_status]);
        $this->assertNotNull($o->delivered_at);

        $this->postJson('/rest/v1/rpc/admin_undo_delivery', ['_order_id' => $id], $h)->assertOk()
            ->assertJsonPath('status', 'shipped')->assertJsonPath('payment_status', 'pending');
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame(['shipped', 'pending', null], [$o->status, $o->payment_status, $o->delivered_at]);
        $this->assertTrue(DB::table('order_events')->where('order_id', $id)->where('event_type', 'delivery_undone')->exists());
        // Only once: it is no longer delivered.
        $this->postJson('/rest/v1/rpc/admin_undo_delivery', ['_order_id' => $id], $h)->assertStatus(400);
        // Delivered again later by the courier works as usual.
        $this->patchJson('/rest/v1/orders?id=eq.'.$id, ['status' => 'delivered'], $h)->assertSuccessful();
        $this->assertNotNull(DB::table('orders')->where('id', $id)->value('delivered_at'));
    }

    public function test_quick_edit_price_and_remove_item_before_booking(): void
    {
        $variant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $variant, 'product_id' => $this->prod, 'stock' => 5]);
        $id = $this->order(['status' => 'confirmed', 'shipping_cost' => 130, 'total' => 3129]);
        \App\Support\Db\Rows::insert('order_items', ['order_id' => $id, 'product_id' => $this->prod, 'product_name' => 'Rack 2', 'product_price' => 2999, 'quantity' => 2, 'total' => 5998]);
        [$a, $b] = DB::table('order_items')->where('order_id', $id)->orderBy('product_name')->pluck('id')->all();
        $h = $this->admin();
        $this->postJson('/rest/v1/rpc/admin_update_order_item_price', ['_order_id' => $id, '_item_id' => $a, '_price' => 2500], $h)->assertOk();
        $this->assertSame(['2500.00', '2500.00'], [(string) DB::table('order_items')->where('id', $a)->value('product_price'), (string) DB::table('order_items')->where('id', $a)->value('total')]);
        $this->assertSame(['8498.00', '8628.00'], array_values((array) DB::table('orders')->where('id', $id)->first(['subtotal', 'total'])));
        $this->postJson('/rest/v1/rpc/admin_update_order_item_price', ['_order_id' => $id, '_item_id' => $a, '_price' => -1], $h)->assertStatus(400);

        $this->postJson('/rest/v1/rpc/admin_remove_order_item', ['_order_id' => $id, '_item_id' => $b], $h)->assertOk();
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $variant)->value('stock'));
        $this->assertSame(['2500.00', '2630.00'], array_values((array) DB::table('orders')->where('id', $id)->first(['subtotal', 'total'])));
        $this->postJson('/rest/v1/rpc/admin_remove_order_item', ['_order_id' => $id, '_item_id' => $a], $h)->assertStatus(400);

        DB::table('orders')->where('id', $id)->update(['consignment_id' => '999']);
        $this->postJson('/rest/v1/rpc/admin_update_order_item_price', ['_order_id' => $id, '_item_id' => $a, '_price' => 2000], $h)->assertStatus(400);
    }

    public function test_items_keep_the_regular_price_for_the_invoice(): void
    {
        DB::table('products')->where('id', $this->prod)->update(['compare_price' => 3500]);
        $id = $this->order(['status' => 'pending', 'order_number' => '901']);
        $this->assertSame('3500.00', (string) DB::table('order_items')->where('order_id', $id)->value('regular_price'));
        $r = $this->postJson('/rest/v1/rpc/public_order_lookup_secure', ['_order_number' => '901', '_access_key' => $id], ['apikey' => 'pk'])->assertOk();
        $this->assertEquals(3500, $r->json('items.0.regular_price'));
        // No offer: no regular price.
        DB::table('products')->where('id', $this->prod)->update(['compare_price' => 2000]);
        $id2 = $this->order(['status' => 'pending', 'order_number' => '902']);
        $this->assertNull(DB::table('order_items')->where('order_id', $id2)->value('regular_price'));
    }
}
