<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** "/": the landing page chosen in Admin → Landing pages. */
class HomeLandingTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        Cache::flush();
        $this->dir = sys_get_temp_dir().'/zb-home-'.Str::random(6);
        mkdir($this->dir);
        file_put_contents($this->dir.'/index.html', '<!doctype html><html lang="bn"><head><meta charset="UTF-8" /><title>Shop</title></head><body><div id="root"></div></body></html>');
        $this->app->usePublicPath($this->dir);
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function page(string $slug, string $status = 'published', ?string $productId = null): string
    {
        $id = (string) Str::uuid();
        DB::table('landing_pages')->insert(['id' => $id, 'slug' => $slug, 'title' => 'T', 'product_id' => $productId, 'status' => $status,
            'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function staff(): array
    {
        $id = (string) Str::uuid();
        $email = 'admin-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'admin']);
        $t = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['Authorization' => 'Bearer '.$t];
    }

    private function lp(array $b, array $h = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/landing-pages', $b, $h);
    }

    private function bootstrap(string $html): ?array
    {
        return preg_match('#<script id="__LP_BOOTSTRAP__" type="application/json">(.+?)</script>#s', $html, $m) ? json_decode($m[1], true) : null;
    }

    public function test_home_is_a_plain_shell_until_a_page_is_chosen(): void
    {
        $this->page('one');
        $this->assertNull($this->bootstrap($this->get('/')->assertOk()->getContent()));
        $this->lp(['action' => 'home'])->assertOk()->assertExactJson(['page' => null]);
    }

    public function test_admin_chooses_and_changes_the_home_page(): void
    {
        $h = $this->staff();
        $one = $this->page('one');
        $two = $this->page('two');

        $this->lp(['action' => 'home_set', 'id' => $one])->assertStatus(401);
        $this->lp(['action' => 'home_set', 'id' => $one], $h)->assertOk()->assertExactJson(['home_id' => $one]);
        $d = $this->bootstrap($this->get('/')->assertOk()->getContent());
        $this->assertSame('one', $d['page']['slug']);
        $this->assertTrue($d['home']);
        $this->lp(['action' => 'home'])->assertOk()->assertJsonPath('page.slug', 'one');
        $this->assertSame($one, $this->lp(['action' => 'list'], $h)->json('home_id'));

        $this->lp(['action' => 'home_set', 'id' => $two], $h)->assertOk();
        $this->assertSame('two', $this->bootstrap($this->get('/')->getContent())['page']['slug']);
        $this->assertStringContainsString('/lp/one</loc>', $this->get('/sitemap.xml')->getContent());
        $this->assertStringNotContainsString('/lp/two</loc>', $this->get('/sitemap.xml')->getContent());

        $this->lp(['action' => 'home_set', 'id' => ''], $h)->assertOk()->assertExactJson(['home_id' => null]);
        $this->assertNull($this->bootstrap($this->get('/')->getContent()));
    }

    public function test_only_a_live_page_can_be_chosen_and_home_empties_when_it_stops_being_live(): void
    {
        $h = $this->staff();
        $draft = $this->page('draft', 'draft');
        $this->lp(['action' => 'home_set', 'id' => $draft], $h)->assertStatus(422);
        $this->lp(['action' => 'home_set', 'id' => (string) Str::uuid()], $h)->assertStatus(404);

        $one = $this->page('one');
        $this->lp(['action' => 'home_set', 'id' => $one], $h)->assertOk();
        $this->lp(['action' => 'delete', 'id' => $one], $h)->assertOk();
        $this->assertNull($this->bootstrap($this->get('/')->assertOk()->getContent()));
        $this->lp(['action' => 'home'])->assertExactJson(['page' => null]);
    }

    public function test_home_carries_the_pixel_product_view_and_click_cookie(): void
    {
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 2999, 'is_active' => 1]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config', 'value' => json_encode(['pixel_id' => '1709214137264760', 'browser_pixel_enabled' => true])]);
        $id = $this->page('rack', 'published', $p);
        DB::table('landing_settings')->insert(['key' => 'home', 'value' => json_encode(['page_id' => $id]), 'updated_at' => now()]);

        $r = $this->get('https://chinastorebdb.com/?utm_source=facebook&fbclid=IwAR_Ab-1')->assertOk();
        $this->assertStringContainsString('window.__zbPixel="1709214137264760";', $r->getContent());
        $this->assertMatchesRegularExpression('#window.__zbView=\{"id":"'.$p.'","name":"Rack","price":2999(\.0)?,"path":"/"\};#', $r->getContent());
        $cookie = collect($r->headers->getCookies())->first(fn ($c) => $c->getName() === '_fbc');
        $this->assertNotNull($cookie);
        $this->assertStringEndsWith('.IwAR_Ab-1', (string) $cookie->getValue());
        $this->assertStringNotContainsString('__zbPixels', $r->getContent());
        // additional browser Pixels are listed for the early script; the main one, bad IDs and browser-off ones are not
        DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode(['pixel_id' => '1709214137264760', 'browser_pixel_enabled' => true,
            'extra_pixels' => [['id' => '2222222'], ['id' => '1709214137264760'], ['id' => 'x9'], ['id' => '3333333', 'browser' => false]]])]);
        $this->assertStringContainsString('window.__zbPixel="1709214137264760";window.__zbPixels=["2222222"];', $this->get('/')->getContent());
    }

    public function test_home_keeps_the_bare_domain_as_its_canonical_and_can_be_ab_tested(): void
    {
        $id = $this->page('one');
        $this->page('two');
        DB::table('landing_settings')->insert(['key' => 'home', 'value' => json_encode(['page_id' => $id]), 'updated_at' => now()]);

        $html = $this->get('/')->assertOk()->getContent();
        $this->assertMatchesRegularExpression('#<link rel="canonical" href="https?://[^"/]+/" />#', $html);

        DB::table('landing_pages')->where('id', $id)->update(['ab_slug' => 'two', 'ab_share' => 100, 'ab_started_at' => now()]);
        $this->get('/?fbclid=abc')->assertRedirect('/lp/two?fbclid=abc');
    }

    public function test_a_page_offers_its_chosen_products_as_packages(): void
    {
        $product = function (string $slug, bool $active = true): string {
            $id = (string) Str::uuid();
            DB::table('products')->insert(['id' => $id, 'name_en' => $slug, 'slug' => $slug, 'price' => 100, 'cost_price' => 40, 'is_active' => $active]);

            return $id;
        };
        [$five, $six, $seven, $off] = [$product('five'), $product('six'), $product('seven'), $product('off', false)];
        $page = $this->page('packs', 'published', $five);

        $this->lp(['action' => 'get', 'slug' => 'packs'])->assertOk()->assertJsonPath('products', []);

        DB::table('landing_pages')->where('id', $page)->update(['content' => json_encode(['v' => 2, 'productIds' => [$seven, $off, $six, $five, 'missing']])]);
        $list = $this->lp(['action' => 'get', 'slug' => 'packs'])->assertOk()->json('products');
        $this->assertSame(['five', 'seven', 'six'], array_column($list, 'slug'));
        $this->assertArrayNotHasKey('cost_price', $list[0]);
    }

    public function test_warm_offer_pages_get_the_original_wording_and_keep_photos(): void
    {
        $id = $this->page('offer');
        $content = ['v' => 2, 'pageStyle' => new \stdClass, 'sections' => [['columns' => [['widgets' => [
            ['type' => 'badge', 'props' => ['text' => 'সহবাস চলবে একটানা ৩০ থেকে ৪০ মিনিট!']],
            ['type' => 'image', 'props' => ['src' => '/storage/v1/object/public/product-images/a.webp', 'alt' => 'বেল্ট সিস্টেম প্রিমিয়াম']],
            ['type' => 'text', 'props' => ['text' => 'My own edit']],
        ]]]]]];
        DB::table('landing_pages')->where('id', $id)->update(['template_key' => 'warm-offer', 'content' => json_encode($content, JSON_UNESCAPED_UNICODE)]);

        (require database_path('migrations/2026_12_22_000100_warm_offer_original_text.php'))->up();

        $raw = (string) DB::table('landing_pages')->where('id', $id)->value('content');
        $this->assertStringContainsString('"pageStyle":{}', str_replace(' ', '', $raw));
        $w = json_decode($raw, true)['sections'][0]['columns'][0]['widgets'];
        $this->assertSame('সহ*বাস চলবে একটানা ৩০ থেকে ৪০ মিনিট!', $w[0]['props']['text']);
        $this->assertSame('/storage/v1/object/public/product-images/a.webp', $w[1]['props']['src']);
        $this->assertSame('My own edit', $w[2]['props']['text']);
    }

    public function test_warm_offer_pages_get_the_new_font_and_bigger_text_but_keep_chosen_sizes(): void
    {
        $id = $this->page('offer-font');
        $content = ['v' => 2, 'theme' => ['font' => 'hind'], 'sections' => [['columns' => [['widgets' => [
            ['type' => 'heading', 'props' => ['text' => 'A'], 'style' => ['size' => 40, 'm' => ['size' => 30]]],
            ['type' => 'text', 'props' => ['text' => 'B'], 'style' => ['size' => 18, 'color' => 'muted']],
            ['type' => 'text', 'props' => ['text' => 'C'], 'style' => ['size' => 27]],
            ['type' => 'badge', 'props' => ['text' => 'D'], 'style' => new \stdClass],
        ]]]]]];
        DB::table('landing_pages')->where('id', $id)->update(['template_key' => 'warm-offer', 'content' => json_encode($content)]);

        (require database_path('migrations/2026_12_22_000200_warm_offer_lalsalu_font.php'))->up();

        $saved = json_decode((string) DB::table('landing_pages')->where('id', $id)->value('content'), true);
        $w = $saved['sections'][0]['columns'][0]['widgets'];
        $this->assertSame('lalsalu', $saved['theme']['font']);
        $this->assertSame([50, 40], [$w[0]['style']['size'], $w[0]['style']['m']['size']]);
        $this->assertSame(['size' => 23], $w[1]['style']);
        $this->assertSame(27, $w[2]['style']['size']);
        $this->assertSame(24, $w[3]['style']['size']);
    }

    public function test_warm_offer_pages_get_phone_sizes_without_touching_the_computer_layout(): void
    {
        $id = $this->page('offer-phone');
        $content = ['v' => 2, 'sections' => [['style' => ['padT' => 30], 'columns' => [['widgets' => [
            ['type' => 'heading', 'props' => ['text' => 'A'], 'style' => ['size' => 50, 'm' => ['size' => 40]]],
            ['type' => 'text', 'props' => ['text' => 'B'], 'style' => ['size' => 23, 'm' => ['size' => 21]]],
        ]]]]]];
        DB::table('landing_pages')->where('id', $id)->update(['template_key' => 'warm-offer', 'content' => json_encode($content)]);

        (require database_path('migrations/2026_12_22_000400_warm_offer_phone_sizes.php'))->up();

        $section = json_decode((string) DB::table('landing_pages')->where('id', $id)->value('content'), true)['sections'][0];
        $w = $section['columns'][0]['widgets'];
        $this->assertEquals(['padT' => 18, 'padB' => 18], $section['style']['m']); // MySQL JSON reorders keys
        $this->assertSame([50, 32], [$w[0]['style']['size'], $w[0]['style']['m']['size']]);
        $this->assertSame(21, $w[1]['style']['m']['size']);
    }
}
