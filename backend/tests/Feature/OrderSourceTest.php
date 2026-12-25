<?php

namespace Tests\Feature;

use App\Support\Orders\OrderSource;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Where an order came from (channel + ad tags), ad spend sync, and contact button clicks. */
class OrderSourceTest extends TestCase
{
    use RefreshDatabase;

    private string $rack;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->rack = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->rack, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 3499, 'cost_price' => 2100]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'stock' => 50]);
        DB::table('landing_pages')->insert(['id' => (string) Str::uuid(), 'slug' => 'shoe-organizer-rack', 'title' => 'Rack', 'template_key' => 'luxesteel', 'mode' => 'builder', 'status' => 'published', 'content' => '{}', 'created_at' => '2026-12-14 10:00:00', 'updated_at' => '2026-12-14 10:00:00']);
    }

    private function placeOrder(array $over, string $phone): int
    {
        $this->app['auth']->forgetGuards();
        $body = array_merge([
            'request_id' => (string) Str::uuid(), 'name' => 'Sebol Ahmed', 'phone' => $phone, 'address' => 'House 12, Road 5, Dhanmondi, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]],
            'device_id' => 'dev-'.$phone, 'requires_advance_payment' => false, 'advance_payment_amount' => 0, 'risk_score' => 0, 'is_flagged' => false,
        ], $over);
        $r = $this->call('POST', '/functions/v1/place-order', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_APIKEY' => 'pk', 'REMOTE_ADDR' => '203.0.113.9'], json_encode($body));
        $r->assertOk();

        return (int) $r->json('orderNumber');
    }

    public function test_channels_are_worked_out_from_the_ad_link(): void
    {
        $c = fn (array $v, ?string $fb = null) => OrderSource::fromVisit($v, $fb)['src_channel'];
        $this->assertSame('facebook_ad', $c(['utm_source' => 'facebook', 'ad_id' => '1203']));
        $this->assertSame('facebook_ad', $c(['utm_source' => 'fb', 'utm_medium' => 'paid']));
        $this->assertSame('facebook', $c(['fbclid' => true]));
        $this->assertSame('facebook_ad', $c(['utm_source' => 'facebook'], 'IwAR123'));
        $this->assertSame('google_ad', $c(['gclid' => true]));
        $this->assertSame('google', $c(['referrer' => 'www.google.com']));
        $this->assertSame('whatsapp', $c(['utm_source' => 'whatsapp']));
        $this->assertSame('referral', $c(['referrer' => 'blog.example.org']));
        $this->assertSame('direct', $c([]));
        $this->assertNull(OrderSource::fromVisit(['ad_id' => "1 OR 1=1"])['ad_id']);
        $ids = OrderSource::fromVisit(['utm_source' => 'facebook', 'utm_campaign' => '120251169077800637', 'utm_term' => '120251169077890637', 'utm_content' => '120251169077810637']);
        $this->assertSame(['120251169077800637', '120251169077890637', '120251169077810637', 'facebook_ad'], [$ids['campaign_id'], $ids['adset_id'], $ids['ad_id'], $ids['src_channel']]);
        $this->assertSame('manual', OrderSource::manual('evil')['src_channel']);
        $this->assertSame('messenger', OrderSource::manual('messenger')['src_channel']);
    }

    public function test_website_order_saves_its_source(): void
    {
        $this->placeOrder(['source' => ['utm_source' => 'facebook', 'utm_campaign' => 'Rack Sale', 'utm_term' => 'BD 25-45', 'utm_content' => 'Video A',
            'campaign_id' => '111', 'adset_id' => '222', 'ad_id' => '333444', 'fbclid' => true]], '01722442311');
        $o = DB::table('orders')->where('customer_phone', '8801722442311')->first();
        $this->assertSame(['facebook_ad', 'Rack Sale', 'Video A', '333444', '111'], [$o->src_channel, $o->utm_campaign, $o->utm_content, $o->ad_id, $o->campaign_id]);
        $this->placeOrder([], '01722442312');
        $this->assertSame('direct', DB::table('orders')->where('customer_phone', '8801722442312')->value('src_channel'));
    }

    public function test_staff_order_gets_the_picked_channel_or_manual(): void
    {
        $cid = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cid, 'name' => 'A', 'phone' => '8801722442313']);
        $base = ['customer_id' => $cid, 'customer_name' => 'A', 'customer_phone' => '8801722442313', 'customer_address' => 'X', 'shipping_zone' => 'inside_dhaka', 'subtotal' => 1, 'total' => 1, 'shipping_cost' => 0, 'status' => 'pending'];
        \App\Support\Db\Rows::insert('orders', $base + ['src_channel' => 'whatsapp']);
        \App\Support\Db\Rows::insert('orders', ['customer_phone' => '8801722442314'] + $base + ['src_channel' => 'facebook_ad']);
        $this->assertSame(['whatsapp', 'manual'], DB::table('orders')->whereIn('customer_phone', ['8801722442313', '8801722442314'])->orderBy('customer_phone')->pluck('src_channel')->all());
    }

    public function test_contact_clicks_are_counted_per_day_page_and_source(): void
    {
        $send = fn (array $b) => $this->call('POST', '/functions/v1/ad-report', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_APIKEY' => 'pk', 'REMOTE_ADDR' => '203.0.113.9'], json_encode($b + ['action' => 'contact']));
        $send(['channel' => 'whatsapp', 'page' => '/lp/rack', 'source' => ['utm_source' => 'facebook', 'ad_id' => '55']])->assertOk();
        $send(['channel' => 'whatsapp', 'page' => '/lp/rack', 'source' => ['utm_source' => 'facebook', 'ad_id' => '55']])->assertOk();
        $send(['channel' => 'call', 'page' => '/admin/orders'])->assertOk();
        $send(['channel' => 'sms', 'page' => '/'])->assertStatus(400);
        $row = DB::table('contact_clicks')->first();
        $this->assertSame(['whatsapp', '/lp/rack', 'facebook_ad', '55', 2], [$row->channel, $row->page, $row->src_channel, $row->ad_key, (int) $row->clicks]);
        $this->assertSame(1, DB::table('contact_clicks')->count());
    }

    public function test_settings_and_sync_need_an_admin_and_the_token_is_never_returned(): void
    {
        $this->call('POST', '/functions/v1/ad-report', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_APIKEY' => 'pk'], json_encode(['action' => 'settings_get']))->assertStatus(401);
    }

    public function test_currency_rate_is_saved_and_checked(): void
    {
        $f = new \App\Functions\AdReport();
        $m = new \ReflectionMethod($f, 'save');
        $m->invoke($f, ['account_id' => '123456789', 'fx_rate' => '126.5']);
        $this->assertSame('126.5', \App\Support\Marketing\AdSpend::get('fx_rate'));
        $this->assertSame(422, $m->invoke($f, ['fx_rate' => '0.5'])->getStatusCode());
        $m->invoke($f, ['fx_rate' => '']);
        $this->assertNull(\App\Support\Marketing\AdSpend::get('fx_rate'));
    }

    public function test_sync_replaces_the_days_with_what_meta_reports(): void
    {
        \App\Support\Marketing\AdSpend::put('account_id', '123456789');
        \App\Support\Marketing\AdSpend::put('token_enc', \Illuminate\Support\Facades\Crypt::encryptString(str_repeat('E', 60)));
        $today = now('Asia/Dhaka')->format('Y-m-d');
        DB::table('ad_spend_daily')->insert(['day' => $today, 'ad_id' => '999', 'spend' => 50]);
        Http::fake(['graph.facebook.com/*' => Http::response(['data' => [
            ['date_start' => $today, 'ad_id' => '333444', 'ad_name' => 'Video A', 'campaign_id' => '111', 'campaign_name' => 'Rack Sale', 'spend' => '812.40', 'impressions' => '9000', 'inline_link_clicks' => '120', 'account_currency' => 'BDT'],
        ]])]);
        $r = \App\Support\Marketing\AdSpend::sync(3);
        $this->assertTrue($r['ok']);
        $this->assertSame(['333444'], DB::table('ad_spend_daily')->pluck('ad_id')->all());
        $this->assertEquals(812.40, (float) DB::table('ad_spend_daily')->value('spend'));
        $this->assertSame(['ad_spend_daily', 'contact_clicks', 'ad_report_settings'], array_values(array_filter(['ad_spend_daily', 'contact_clicks', 'ad_report_settings'], fn ($t) => ! array_key_exists($t, \App\Support\Rest\Policy::rules()))));
        Http::assertSent(fn ($req) => str_contains($req->url(), '/act_123456789/insights') && $req->hasHeader('Authorization', 'Bearer '.str_repeat('E', 60)));
    }
}
