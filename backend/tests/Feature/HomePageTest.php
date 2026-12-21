<?php

namespace Tests\Feature;

use App\Http\Controllers\HomePageController;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** "/": the app shell with the banners, the first banner photo preload and the header+hero snapshot. */
class HomePageTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        Cache::flush();
        $this->dir = sys_get_temp_dir().'/zb-home-'.Str::random(6);
        mkdir($this->dir.'/.vite', 0777, true);
        mkdir($this->dir.'/assets');
        file_put_contents($this->dir.'/assets/index-s.css', 'body{color:red}');
        file_put_contents($this->dir.'/index.html', '<!doctype html><html lang="bn"><head><meta charset="UTF-8" /><title>Zabely</title>'
            .'<link rel="canonical" href="https://chinastorebdb.com/" /><script type="module" crossorigin src="/assets/index-a.js"></script><link rel="stylesheet" crossorigin href="/assets/index-s.css"></head><body><div id="root"></div></body></html>');
        file_put_contents($this->dir.'/.vite/manifest.json', json_encode([
            'index.html' => ['file' => 'assets/index-a.js', 'isEntry' => true],
            '_Index-c.js' => ['file' => 'assets/Index-c.js', 'name' => 'Index', 'isDynamicEntry' => true, 'imports' => ['index.html']],
        ]));
        $this->app->usePublicPath($this->dir);
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        DB::table('banners')->insert(['id' => (string) Str::uuid(), 'title_en' => 'Big offer', 'sort_order' => 0, 'is_active' => 1,
            'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/branding/banners/big.webp', 'link_url' => '/product/shoe-rack']);
        DB::table('banners')->insert(['id' => (string) Str::uuid(), 'title_en' => 'Off', 'sort_order' => 1, 'is_active' => 0,
            'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/branding/banners/off.webp']);
    }

    public function test_home_carries_banners_preload_and_code_hints(): void
    {
        $html = $this->get('/')->assertOk()->getContent();
        $this->assertMatchesRegularExpression('#<meta charset="UTF-8" /><link rel="preload" as="image" href="https://chinastorebdb.com/storage/v1/render/image/public/branding/banners/big.webp\?width=1200&amp;quality=80&amp;resize=contain" imagesrcset="[^"]*width=480[^"]*width=1600[^"]*" imagesizes="\(min-width: 1280px\) 1216px, 100vw" fetchpriority="high"#', $html);
        $this->assertStringContainsString('<link rel="modulepreload" crossorigin fetchpriority="low" href="/assets/Index-c.js">', $html);
        $this->assertMatchesRegularExpression('#<script id="__HOMEPAGE_BOOTSTRAP__" type="application/json">\{"banners":\[\{[^<]*"title_en":"Big offer"#', $html);
        $this->assertStringNotContainsString('off.webp', $html);
        $this->assertStringContainsString('<div id="root"></div>', $html); // no snapshot made yet
        // The stylesheet is in the page itself (no render-blocking request)
        $this->assertStringContainsString('<style data-inline-css="/assets/index-s.css">body{color:red}</style>', $html);
        $this->assertStringNotContainsString('<link rel="stylesheet" crossorigin href="/assets/index-s.css">', $html);
    }

    public function test_phone_banner_images_get_their_own_preload(): void
    {
        DB::table('banners')->where('title_en', 'Big offer')->update(['mobile_image_url' => 'https://chinastorebdb.com/storage/v1/object/public/branding/banners/big-phone.webp']);
        $html = $this->get('/')->assertOk()->getContent();
        $this->assertStringContainsString('big-phone.webp?width=768&amp;quality=80&amp;resize=contain"', $html);
        $this->assertStringContainsString('media="(max-width: 639px)"', $html);
        $this->assertStringContainsString('media="(min-width: 640px)"', $html);
    }

    public function test_snapshot_only_while_banners_and_settings_are_unchanged(): void
    {
        $data = [
            'banners' => $this->getJson('/rest/v1/banners?select='.HomePageController::BANNER_SELECT.'&is_active=eq.true&order=sort_order.asc', ['apikey' => 'x'])->json(),
            'settings' => $this->getJson('/rest/v1/site_settings?select=key,value&order=key.asc', ['apikey' => 'x'])->json(),
            'menus' => $this->getJson('/rest/v1/menu_items?select=id,menu_id,title_en,url,parent_id,sort_order,is_active&is_active=eq.true&order=sort_order.asc,id.asc', ['apikey' => 'x'])->json(),
        ];
        mkdir($this->dir.'/__snapshots');
        file_put_contents($this->dir.'/__snapshots/home.json', json_encode(['html' => '<header>H</header><main><div data-hero>B</div></main>', 'basis' => HomePageController::basis($data)]));
        $html = $this->get('/')->assertOk()->getContent();
        $this->assertStringContainsString('<div id="root"><header>H</header>', $html);
        $this->assertStringContainsString('data-prerender-path="/"', $html);
        // With the snapshot, the app's code starts after the banner photo (loader at the end of <body>)
        $this->assertStringNotContainsString('<script type="module"', $html);
        $this->assertStringContainsString('<script data-app-loader>', $html);
        $this->assertStringContainsString('"entry":"/assets/index-a.js"', $html);

        DB::table('banners')->where('title_en', 'Big offer')->update(['link_url' => '/shop']);
        DB::table('storefront_revision')->where('id', 1)->update(['rev' => 2]);
        $html = $this->get('/')->assertOk()->getContent();
        $this->assertStringContainsString('<div id="root"></div>', $html);
    }

    public function test_saved_theme_and_settings_are_in_the_page_and_the_stylesheet(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'theme_config', 'value' => json_encode(['primary' => '10 90% 40%', 'darkMode' => true, 'fontFamily' => 'Poppins'])]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'site_info', 'value' => json_encode(['name_en' => 'Zabely', 'header_logo_url' => 'https://x/logo.png'])]);

        $html = $this->get('/')->assertOk()->getContent();
        $this->assertStringContainsString('<style id="zb-theme">html:root{--primary:10 90% 40%;', $html);
        $this->assertStringContainsString("--font-body:'Poppins',", $html);
        $this->assertMatchesRegularExpression('#<html class="dark"#', $html);
        $this->assertMatchesRegularExpression('#<script id="__SETTINGS_BOOTSTRAP__" type="application/json">\{"rows":\[[^<]*"key":"site_info"[^<]*header_logo_url#', $html);

        $css = $this->get('/theme-vars')->assertOk()->assertHeader('Content-Type', 'text/css; charset=UTF-8')->getContent();
        $this->assertStringStartsWith('html:root{--primary:10 90% 40%;', $css);
        // a hand-edited value can never break out of the stylesheet
        DB::table('site_settings')->where('key', 'theme_config')->update(['value' => json_encode(['primary' => '1;}body{display:none', 'fontFamily' => "x';}"])]);
        $this->assertStringContainsString('--primary:24 85% 50%;', $this->get('/theme-vars')->getContent());
    }
}
