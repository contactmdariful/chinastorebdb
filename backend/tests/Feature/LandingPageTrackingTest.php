<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /lp/{slug}: the app shell with the landing page's product for the early Meta script, and the click cookie. */
class LandingPageTrackingTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        Cache::flush();
        $this->dir = sys_get_temp_dir().'/zb-public-'.Str::random(6);
        mkdir($this->dir.'/.vite', 0777, true);
        file_put_contents($this->dir.'/index.html', '<!doctype html><html lang="bn"><head><meta charset="UTF-8" /><title>ChinaStoreBD – Online Shopping</title>'
            .'<meta name="description" content="home"><meta property="og:type" content="website" /><meta property="og:url" content="https://chinastorebdb.com/" />'
            .'<meta property="og:title" content="home" /><meta property="og:description" content="home" /><meta property="og:image" content="https://chinastorebdb.com/og.png" />'
            .'<link rel="canonical" href="https://chinastorebdb.com/" /><script type="module" src="/assets/index-a.js"></script></head><body><div id="root"></div></body></html>');
        file_put_contents($this->dir.'/.vite/manifest.json', json_encode([
            'index.html' => ['file' => 'assets/index-a.js', 'isEntry' => true, 'imports' => ['_query-b.js']],
            '_query-b.js' => ['file' => 'assets/query-b.js'],
            '_ProductDetail-c.js' => ['file' => 'assets/ProductDetail-c.js', 'name' => 'ProductDetail', 'isDynamicEntry' => true, 'imports' => ['index.html', '_query-b.js', '_offers-d.js']],
            '_offers-d.js' => ['file' => 'assets/offers-d.js'],
            '_LandingPage-e.js' => ['file' => 'assets/LandingPage-e.js', 'name' => 'LandingPage', 'isDynamicEntry' => true, 'imports' => ['index.html', '_query-b.js', '_render-f.js']],
            '_render-f.js' => ['file' => 'assets/Render-f.js'],
        ]));
        $this->app->usePublicPath($this->dir);
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => 'শু র‍্যাক | Shoe Rack', 'slug' => 'shoe-rack', 'price' => 2999, 'compare_price' => 4500,
            'cost_price' => 1234.56, 'short_description' => 'স্টিলের <b>৪ লেয়ার</b> র‍্যাক', 'is_active' => 1, 'highlights' => json_encode(['মরিচা ধরে না'], JSON_UNESCAPED_UNICODE)]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'sort_order' => 0,
            'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/product-images/rack.webp']);
        DB::table('products')->insert(['id' => (string) Str::uuid(), 'name_en' => 'Hidden', 'slug' => 'hidden', 'price' => 10, 'is_active' => 0]);
    }

    private function page(string $slug, string $status, ?string $productId): void
    {
        DB::table('landing_pages')->insert(['id' => (string) Str::uuid(), 'slug' => $slug, 'title' => 'T', 'product_id' => $productId, 'status' => $status,
            'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_live_landing_page_hands_its_product_to_the_early_pixel_script(): void
    {
        $id = (string) DB::table('products')->where('slug', 'shoe-rack')->value('id');
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config', 'value' => json_encode(['pixel_id' => '1709214137264760', 'browser_pixel_enabled' => true])]);
        $this->page('rack', 'published', $id);
        $html = $this->get('/lp/rack')->assertOk()->getContent();
        $this->assertStringContainsString('window.__zbPixel="1709214137264760";', $html);
        $this->assertMatchesRegularExpression('#window.__zbView=\{"id":"'.$id.'","name":"[^"]*","price":2999(\.0)?,"path":"/lp/rack"\};#', $html);
    }

    public function test_draft_or_unknown_landing_pages_send_no_product_view(): void
    {
        $id = (string) DB::table('products')->where('slug', 'shoe-rack')->value('id');
        $this->page('draft', 'draft', $id);
        $this->assertStringNotContainsString('__zbView', $this->get('/lp/draft')->assertOk()->getContent());
        $this->assertStringNotContainsString('__zbView', $this->get('/lp/nothing-here')->assertOk()->getContent());
    }

    public function test_live_landing_page_carries_its_own_data_and_code_preloads(): void
    {
        $id = (string) DB::table('products')->where('slug', 'shoe-rack')->value('id');
        $this->page('rack', 'published', $id);
        $html = $this->get('/lp/rack')->assertOk()->getContent();
        $this->assertMatchesRegularExpression('#<script id="__LP_BOOTSTRAP__" type="application/json">(.+?)</script>#s', $html);
        preg_match('#<script id="__LP_BOOTSTRAP__" type="application/json">(.+?)</script>#s', $html, $m);
        $d = json_decode($m[1], true);
        $this->assertSame('rack', $d['page']['slug']);
        $this->assertSame('shoe-rack', $d['product']['slug']);
        $this->assertArrayNotHasKey('cost_price', $d['product']);
        $this->assertStringContainsString('<link rel="modulepreload" crossorigin href="/assets/LandingPage-e.js">', $html);
        $this->assertStringContainsString('href="/assets/Render-f.js"', $html);
        $this->assertStringNotContainsString('href="/assets/query-b.js"', $html);
    }

    public function test_live_landing_page_has_its_own_title_canonical_and_link_preview_in_the_html(): void
    {
        $id = (string) DB::table('products')->where('slug', 'shoe-rack')->value('id');
        $this->page('rack', 'published', $id);
        DB::table('landing_pages')->where('slug', 'rack')->update(['seo_title' => 'Steel "Rack" offer', 'seo_description' => 'Four layers, no rust', 'og_image' => 'https://zabely.com/rack-og.jpg']);
        $html = $this->get('/lp/rack')->assertOk()->getContent();
        $this->assertStringContainsString('<title>Steel &quot;Rack&quot; offer</title>', $html);
        $this->assertStringContainsString('<meta name="description" content="Four layers, no rust">', $html);
        $this->assertStringContainsString('<meta property="og:image" content="https://zabely.com/rack-og.jpg" />', $html);
        $this->assertMatchesRegularExpression('#<link rel="canonical" href="https?://[^"]+/lp/rack" />#', $html);
        $this->assertStringNotContainsString('rel="canonical" href="https://zabely.com/" ', $html);
    }

    public function test_ab_test_sends_its_share_of_visitors_to_page_b_and_keeps_them_there(): void
    {
        $id = (string) DB::table('products')->where('slug', 'shoe-rack')->value('id');
        $this->page('rack', 'published', $id);
        $this->page('rack-b', 'published', $id);
        DB::table('landing_pages')->where('slug', 'rack')->update(['ab_slug' => 'rack-b', 'ab_share' => 100, 'ab_started_at' => '2026-12-24 00:00:00']);
        $r = $this->get('/lp/rack?fbclid=abc&utm_source=fb');
        $r->assertRedirect('/lp/rack-b?fbclid=abc&utm_source=fb');
        $cookie = collect($r->headers->getCookies())->first(fn ($c) => str_starts_with($c->getName(), 'zb_ab_'));
        $this->assertSame('b', $cookie->getValue());
        // a visitor already on side A stays on A, even at 100%
        $this->withUnencryptedCookie($cookie->getName(), 'a')->get('/lp/rack')->assertOk();
        // the owner can look at page A itself
        $this->get('/lp/rack?ab=off')->assertOk();
        // page B not live: nobody is sent there
        DB::table('landing_pages')->where('slug', 'rack-b')->update(['status' => 'draft']);
        $this->get('/lp/rack')->assertOk();
    }

    public function test_draft_landing_page_data_is_not_written_into_the_html(): void
    {
        $this->page('draft', 'draft', null);
        $this->assertStringNotContainsString('__LP_BOOTSTRAP__', $this->get('/lp/draft')->assertOk()->getContent());
    }
}
