<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Orders remember the landing page they were placed on; old orders are filled in from their saved page address. */
class LandingOrderSourceTest extends TestCase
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

    private function place(array $over, string $phone): int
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

    private function slugOf(string $phone): ?string
    {
        return DB::table('orders')->where('customer_phone', $phone)->value('landing_slug');
    }

    public function test_order_keeps_the_landing_page_it_was_placed_on(): void
    {
        $this->place(['landing_slug' => 'shoe-organizer-rack'], '01722442301');
        $this->assertSame('shoe-organizer-rack', $this->slugOf('8801722442301'));
    }

    public function test_unknown_or_malformed_landing_slugs_are_ignored_and_normal_orders_have_none(): void
    {
        $this->place(['landing_slug' => 'no-such-page'], '01722442302');
        $this->place(['landing_slug' => "x' OR 1=1 --"], '01722442303');
        $this->place([], '01722442304');
        foreach (['8801722442302', '8801722442303', '8801722442304'] as $p) {
            $this->assertNull($this->slugOf($p));
        }
    }

    public function test_migration_fills_old_orders_from_their_saved_page_address(): void
    {
        $this->place([], '01722442305');
        $this->place([], '01722442306');
        $this->place([], '01722442307');
        DB::table('orders')->where('customer_phone', '8801722442305')->update(['meta_checkout_url' => 'https://chinastorebdb.com/lp/shoe-organizer-rack?utm_source=fb']);
        DB::table('orders')->where('customer_phone', '8801722442306')->update(['meta_landing_url' => 'https://chinastorebdb.com/lp/shoe-organizer-rack']);
        DB::table('orders')->where('customer_phone', '8801722442307')->update(['meta_checkout_url' => 'https://chinastorebdb.com/lp/other-page']);

        $m = require database_path('migrations/2026_12_16_000300_add_landing_slug_to_orders.php');
        $m->up();

        $this->assertSame('shoe-organizer-rack', $this->slugOf('8801722442305'));
        $this->assertSame('shoe-organizer-rack', $this->slugOf('8801722442306'));
        $this->assertNull($this->slugOf('8801722442307'));
    }
}
