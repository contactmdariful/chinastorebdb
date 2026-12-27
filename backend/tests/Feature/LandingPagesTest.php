<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class LandingPagesTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): array
    {
        $id = (string) Str::uuid();
        $email = 'admin-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'admin']);
        $t = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$t];
    }

    private function lp(array $b, array $h = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/landing-pages', $b, $h);
    }

    public function test_drafts_are_staff_only_and_published_pages_show_only_public_product_fields(): void
    {
        $h = $this->staff();
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Honey', 'slug' => 'honey', 'price' => 900, 'cost_price' => 300, 'is_active' => 1]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'image_url' => 'https://x/h.webp', 'sort_order' => 0]);

        $saved = $this->lp(['action' => 'save', 'title' => 'Honey page', 'slug' => 'honey-offer', 'product_id' => $p,
            'content' => ['blocks' => [['id' => 'a', 'type' => 'hero', 'props' => ['title' => 'মধু']]]]], $h)->assertOk()->json('page');
        $this->assertSame('draft', $saved['status']);

        $this->lp(['action' => 'get', 'slug' => 'honey-offer'])->assertStatus(404);
        $this->lp(['action' => 'get', 'slug' => 'honey-offer'], $h)->assertOk();

        $this->lp(['action' => 'save', 'id' => $saved['id'], 'title' => 'Honey page', 'slug' => 'honey-offer', 'product_id' => $p, 'status' => 'published',
            'content' => $saved['content']], $h)->assertOk();
        $r = $this->lp(['action' => 'get', 'slug' => 'honey-offer'])->assertOk();
        $this->assertSame('hero', $r->json('page.content.blocks.0.type'));
        $this->assertSame(900, (int) $r->json('product.price'));
        $this->assertArrayNotHasKey('cost_price', $r->json('product'));
        $this->assertStringNotContainsString('cost_price', $r->getContent());

        $this->lp(['action' => 'view', 'slug' => 'honey-offer'])->assertOk();
        $this->assertSame(1, (int) DB::table('landing_pages')->where('slug', 'honey-offer')->value('views'));
    }

    public function test_only_staff_can_change_pages_and_addresses_are_unique_and_safe(): void
    {
        $h = $this->staff();
        $this->lp(['action' => 'save', 'title' => 'x'])->assertStatus(401);
        $this->lp(['action' => 'list'])->assertStatus(401);

        $this->lp(['action' => 'save', 'title' => 'One', 'slug' => 'one'], $h)->assertOk();
        $this->lp(['action' => 'save', 'title' => 'Two', 'slug' => 'one'], $h)->assertStatus(409);
        $this->lp(['action' => 'save', 'title' => 'Admin', 'slug' => 'admin'], $h)->assertStatus(422);

        $id = DB::table('landing_pages')->where('slug', 'one')->value('id');
        $copy = $this->lp(['action' => 'duplicate', 'id' => $id], $h)->assertOk()->json('page');
        $this->assertSame('draft', $copy['status']);
        $this->assertCount(2, $this->lp(['action' => 'list'], $h)->json('pages'));
        $this->lp(['action' => 'delete', 'id' => $copy['id']], $h)->assertOk();
        $this->assertCount(1, $this->lp(['action' => 'list'], $h)->json('pages'));
    }

    private function staffWithRole(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $t = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$t];
    }

    public function test_delete_goes_to_trash_and_can_be_restored_or_purged(): void
    {
        $h = $this->staff();
        $page = $this->lp(['action' => 'save', 'title' => 'T', 'slug' => 't-page', 'status' => 'published'], $h)->assertOk()->json('page');
        $this->lp(['action' => 'get', 'slug' => 't-page'])->assertOk();

        $this->lp(['action' => 'delete', 'id' => $page['id']], $h)->assertOk();
        $this->lp(['action' => 'get', 'slug' => 't-page'])->assertStatus(404);
        $this->assertCount(0, $this->lp(['action' => 'list'], $h)->json('pages'));
        $this->assertCount(1, $this->lp(['action' => 'list', 'trash' => true], $h)->json('pages'));
        $this->lp(['action' => 'purge', 'id' => $page['id']], $h)->assertOk()->assertJson(['ok' => true]);

        $other = $this->lp(['action' => 'save', 'title' => 'Keep', 'slug' => 'keep', 'status' => 'published'], $h)->json('page');
        $this->lp(['action' => 'purge', 'id' => $other['id']], $h)->assertJson(['ok' => false]); // not in the trash: untouched
        $this->lp(['action' => 'delete', 'id' => $other['id']], $h);
        $this->lp(['action' => 'restore', 'id' => $other['id']], $h)->assertOk();
        $this->lp(['action' => 'get', 'slug' => 'keep'])->assertOk();
    }

    public function test_scheduled_pages_go_live_at_their_time(): void
    {
        $h = $this->staff();
        $this->lp(['action' => 'save', 'title' => 'Later', 'slug' => 'later', 'status' => 'scheduled', 'publish_at' => now('UTC')->addDay()->toIso8601String()], $h)->assertOk();
        $this->lp(['action' => 'get', 'slug' => 'later'])->assertStatus(404);
        $this->lp(['action' => 'save', 'title' => 'Bad', 'slug' => 'bad', 'status' => 'scheduled', 'publish_at' => 'soon'], $h)->assertStatus(422);

        DB::table('landing_pages')->where('slug', 'later')->update(['publish_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s')]);
        $this->lp(['action' => 'get', 'slug' => 'later'])->assertOk();
        $this->lp(['action' => 'view', 'slug' => 'later'])->assertOk();
        $this->assertSame(1, (int) DB::table('landing_page_views')->sum('views'));
    }

    public function test_history_keeps_changes_once_and_restores(): void
    {
        $h = $this->staff();
        $save = fn (string $t, array $c) => $this->lp(['action' => 'save', 'id' => DB::table('landing_pages')->value('id'), 'title' => 'H', 'slug' => 'hist', 'content' => ['v' => 2, 'sections' => $c, 'n' => $t]], $h)->assertOk();
        $this->lp(['action' => 'save', 'title' => 'H', 'slug' => 'hist', 'content' => ['v' => 2, 'n' => 'one']], $h)->assertOk();
        $id = DB::table('landing_pages')->value('id');
        $save('two', []);
        $save('two', []); // same content: no new entry
        $rows = $this->lp(['action' => 'revisions', 'id' => $id], $h)->assertOk()->json('revisions');
        $this->assertCount(2, $rows);
        $seen = collect($rows)->map(fn ($r) => $this->lp(['action' => 'revision', 'revision_id' => $r['id']], $h)->json('revision.content.n'))->sort()->values()->all();
        $this->assertSame(['one', 'two'], $seen);
    }

    public function test_saved_blocks_custom_css_and_settings(): void
    {
        $h = $this->staff();
        $sec = ['id' => 's1', 'columns' => []];
        $this->lp(['action' => 'block_save', 'name' => '', 'section' => $sec], $h)->assertStatus(422);
        $blocks = $this->lp(['action' => 'block_save', 'name' => 'Hero', 'section' => $sec], $h)->assertOk()->json('blocks');
        $this->assertSame('s1', $blocks[0]['section']['id']);
        $this->assertCount(0, $this->lp(['action' => 'block_delete', 'id' => $blocks[0]['id']], $h)->json('blocks'));

        $this->lp(['action' => 'save', 'title' => 'C', 'slug' => 'css-page', 'status' => 'published',
            'custom_css' => "h1{color:red}</style><script>x</script>@import url(http://evil);\n.a{background:url(javascript:alert(1))}"], $h)->assertOk();
        $css = $this->lp(['action' => 'get', 'slug' => 'css-page'])->json('page.custom_css');
        $this->assertStringContainsString('h1{color:red}', $css);
        foreach (['<', '@import', 'javascript:'] as $bad) {
            $this->assertStringNotContainsString($bad, $css);
        }

        $this->lp(['action' => 'settings_save', 'settings' => ['floating' => ['whatsapp' => '+880 1712-345678', 'mobile' => true], 'keepCart' => true]], $h)->assertOk();
        $pub = $this->lp(['action' => 'get', 'slug' => 'css-page'])->json('settings');
        $this->assertSame('+8801712345678', $pub['floating']['whatsapp']);
        $this->assertTrue($pub['keepCart']);
        $this->assertTrue($pub['stickyBar']['enabled'] === false); // not sent, so off
        // AddToCart / InitiateCheckout wait for the first touch of the order form unless the owner switches page-open events on
        $this->assertFalse($pub['autoEvents']);
        $this->lp(['action' => 'settings_save', 'settings' => ['autoEvents' => true]], $h)->assertOk();
        $this->assertTrue($this->lp(['action' => 'get', 'slug' => 'css-page'])->json('settings.autoEvents'));
    }

    public function test_stats_count_orders_from_exactly_that_page(): void
    {
        $h = $this->staff();
        $this->lp(['action' => 'save', 'title' => 'A', 'slug' => 'honey', 'status' => 'published'], $h);
        $this->lp(['action' => 'save', 'title' => 'B', 'slug' => 'honey-offer', 'status' => 'published'], $h);
        $this->lp(['action' => 'view', 'slug' => 'honey']);
        $this->lp(['action' => 'view', 'slug' => 'honey']);
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'R', 'phone' => '01712345678']);
        $mk = fn (string $url, string $status, float $total) => DB::table('orders')->insert(['id' => (string) Str::uuid(), 'customer_id' => $cust, 'order_number' => (string) random_int(10000, 99999),
            'status' => $status, 'customer_name' => 'R', 'customer_phone' => '8801712345678', 'customer_address' => 'Dhaka', 'subtotal' => $total, 'shipping_cost' => 0, 'total' => $total, 'meta_landing_url' => $url]);
        $mk('https://chinastorebdb.com/lp/honey?utm_source=fb', 'pending', 500);
        $mk('https://chinastorebdb.com/lp/honey', 'delivered', 700);
        $mk('https://chinastorebdb.com/lp/honey', 'cancelled', 300);
        $mk('https://chinastorebdb.com/lp/honey-offer', 'pending', 900);

        $rows = collect($this->lp(['action' => 'stats', 'days' => 30], $h)->assertOk()->json('pages'))->keyBy('slug');
        $this->assertSame(3, $rows['honey']['orders']);
        $this->assertSame(1, $rows['honey']['cancelled']);
        $this->assertSame(1200.0, (float) $rows['honey']['revenue']);
        $this->assertSame(2, $rows['honey']['views']);
        $this->assertSame(1, $rows['honey-offer']['orders']);
    }

    public function test_view_only_staff_can_read_but_not_change(): void
    {
        $staff = $this->staffWithRole('staff');
        $h = $this->staff();
        $this->lp(['action' => 'save', 'title' => 'P', 'slug' => 'p'], $h)->assertOk();
        $this->lp(['action' => 'list'], $staff)->assertOk();
        $this->lp(['action' => 'save', 'title' => 'Q', 'slug' => 'q'], $staff)->assertStatus(403);
        $this->lp(['action' => 'delete', 'id' => DB::table('landing_pages')->value('id')], $staff)->assertStatus(403);
    }
}
