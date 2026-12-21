<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /product/{slug}: the app shell with the product inside, its photo preload and link-preview tags. */
class ProductPageTest extends TestCase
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

    public function test_product_page_carries_the_product_photo_preload_and_preview_tags(): void
    {
        $r = $this->get('/product/shoe-rack')->assertOk();
        $this->assertStringContainsString('no-cache', (string) $r->headers->get('Cache-Control'));
        $html = $r->getContent();
        $this->assertStringContainsString('<title>শু র‍্যাক | Shoe Rack | ChinaStoreBD</title>', $html);
        $this->assertMatchesRegularExpression('#<link rel="canonical" href="https?://[^"]+/product/shoe-rack" />#', $html);
        $this->assertStringContainsString('<meta property="og:image" content="https://chinastorebdb.com/storage/v1/object/public/product-images/rack.webp" />', $html);
        $this->assertStringContainsString('content="স্টিলের ৪ লেয়ার র‍্যাক"', $html);
        // Photo preload first in <head>, phone-sized render URL
        $this->assertMatchesRegularExpression('#<meta charset="UTF-8" />(<script>[^<]*</script>)?<link rel="preload" as="image" href="https://chinastorebdb.com/storage/v1/render/image/public/product-images/rack.webp\?width=600&amp;quality=75&amp;resize=contain"#', $html);
        // The product being viewed, for the Pixel snippet's ViewContent at parse time (public fields only)
        $this->assertMatchesRegularExpression('#<script>(window.__zbGeo="[A-Z]{2}";)?(window.__zbPixel="\d+";)?window.__zbView=\{"id":"[0-9a-f-]{36}","name":"[^"]*","price":2999(\.0)?,"path":"/product/shoe-rack"\};</script>#', $html);
        // Only the product page's own code (not the entry's)
        $this->assertStringContainsString('<link rel="modulepreload" crossorigin fetchpriority="low" href="/assets/ProductDetail-c.js">', $html);
        $this->assertStringContainsString('<link rel="modulepreload" crossorigin fetchpriority="low" href="/assets/offers-d.js">', $html);
        $this->assertStringNotContainsString('href="/assets/query-b.js"', $html);
        preg_match('#<script id="__PRODUCT_BOOTSTRAP__" type="application/json">(.*?)</script>#s', $html, $m);
        $payload = json_decode($m[1], true);
        $this->assertSame('shoe-rack', $payload['slug']);
        $this->assertEquals(2999, $payload['row']['price']);
        $this->assertSame(['মরিচা ধরে না'], $payload['row']['highlights']);
        $this->assertCount(1, $payload['row']['product_images']);
        $this->assertArrayNotHasKey('cost_price', $payload['row']);
        $this->assertStringNotContainsString('1234.56', $html);
        $this->assertGreaterThan((time() - 60) * 1000, $payload['ts']);
    }

    public function test_early_pixel_id_comes_from_the_meta_settings(): void
    {
        $set = fn (array $c) => DB::table('site_settings')->updateOrInsert(['key' => 'meta_tracking_config'], ['id' => (string) Str::uuid(), 'value' => json_encode($c)]);
        $this->assertStringNotContainsString('__zbPixel', $this->get('/product/shoe-rack')->getContent());
        $set(['pixel_id' => '1709214137264760', 'browser_pixel_enabled' => true]);
        $this->assertStringContainsString('window.__zbPixel="1709214137264760";', $this->get('/product/shoe-rack')->getContent());
        $this->assertStringContainsString('window.__zbPixel="1709214137264760";', $this->get('/')->getContent());
        // browser Pixel off, or a malformed ID: nothing, so the early script stays silent
        $set(['pixel_id' => '1709214137264760', 'browser_pixel_enabled' => false]);
        $this->assertStringNotContainsString('__zbPixel', $this->get('/product/shoe-rack')->getContent());
        $set(['pixel_id' => '170"</script>', 'browser_pixel_enabled' => true]);
        $this->assertStringNotContainsString('__zbPixel', $this->get('/product/shoe-rack')->getContent());
    }

    public function test_ad_click_id_is_stored_as_fbc_by_the_server(): void
    {
        $r = $this->get('https://chinastorebdb.com/product/shoe-rack?utm_source=facebook&fbclid=IwAR_Ab-1')->assertOk();
        $c = collect($r->headers->getCookies())->first(fn ($c) => $c->getName() === '_fbc');
        $this->assertNotNull($c);
        $this->assertMatchesRegularExpression('/^fb\.1\.\d{13}\.IwAR_Ab-1$/', $c->getValue());
        $this->assertSame('chinastorebdb.com', $c->getDomain());
        $this->assertFalse($c->isHttpOnly()); // the Pixel reads it
        // Same click already stored: not set again
        $r = $this->withUnencryptedCookie('_fbc', 'fb.1.1765000000000.IwAR_Ab-1')->get('https://chinastorebdb.com/product/shoe-rack?fbclid=IwAR_Ab-1');
        $this->assertNull(collect($r->headers->getCookies())->first(fn ($c) => $c->getName() === '_fbc'));
    }

    public function test_price_change_shows_at_once_and_unknown_products_get_the_plain_shell(): void
    {
        $this->get('/product/shoe-rack')->assertOk();
        DB::table('products')->where('slug', 'shoe-rack')->update(['price' => 2799]);
        DB::table('storefront_revision')->where('id', 1)->update(['rev' => 2]); // what every product write does
        preg_match('#__PRODUCT_BOOTSTRAP__" type="application/json">(.*?)</script>#s', $this->get('/product/shoe-rack')->getContent(), $m);
        $this->assertEquals(2799, json_decode($m[1], true)['row']['price']);

        foreach (['/product/hidden', '/product/nope'] as $path) {
            $html = $this->get($path)->assertOk()->getContent();
            $this->assertStringNotContainsString('__PRODUCT_BOOTSTRAP__', $html);
            $this->assertStringContainsString('<div id="root"></div>', $html);
        }
    }

    public function test_first_screen_snapshot_only_while_it_matches_the_product(): void
    {
        preg_match('#__PRODUCT_BOOTSTRAP__" type="application/json">(.*?)</script>#s', $this->get('/product/shoe-rack')->getContent(), $m);
        $row = json_decode($m[1], true)['row'];
        mkdir($this->dir.'/__snapshots/product', 0777, true);
        file_put_contents($this->dir.'/__snapshots/product/shoe-rack.json', json_encode([
            'html' => '<main data-snap>SNAP</main>',
            'basis' => \App\Http\Controllers\ProductPageController::basis($row, []),
        ], JSON_UNESCAPED_UNICODE));

        $html = $this->get('/product/shoe-rack')->getContent();
        $this->assertStringContainsString('<div id="root"><main data-snap>SNAP</main></div>', $html);
        $this->assertStringContainsString('<html data-prerender-path="/product/shoe-rack" lang="bn">', $html);

        // Price changed since the snapshot: no snapshot (the page loads as before), never an old price.
        DB::table('products')->where('slug', 'shoe-rack')->update(['price' => 2799]);
        DB::table('storefront_revision')->where('id', 1)->update(['rev' => 3]);
        $html = $this->get('/product/shoe-rack')->getContent();
        $this->assertStringNotContainsString('SNAP', $html);
        $this->assertStringContainsString('<div id="root"></div>', $html);

        // Back to the price the snapshot shows: it is used again.
        DB::table('products')->where('slug', 'shoe-rack')->update(['price' => 2999]);
        DB::table('storefront_revision')->where('id', 1)->update(['rev' => 4]);
        $this->assertStringContainsString('SNAP', $this->get('/product/shoe-rack')->getContent());
    }
}
