<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Product import: preview first, then apply; matches by SKU or slug; never touches stock of existing products. */
class ProductImportTest extends TestCase
{
    use RefreshDatabase;

    private string $cat;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->cat = (string) Str::uuid();
        DB::table('categories')->insert(['id' => $this->cat, 'name_en' => 'Stools', 'slug' => 'stools']);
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

        return ['Authorization' => 'Bearer '.$token];
    }

    private function send(array $h, string $csv, string $action)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/product-import', ['action' => $action, 'file_name' => 'p.csv', 'file_base64' => base64_encode($csv)], $h);
    }

    public function test_only_admin_roles_may_import(): void
    {
        $csv = "Name,Price\nStool,100\n";
        $this->send($this->login('staff'), $csv, 'preview')->assertStatus(403);
        $this->app['auth']->forgetGuards();
        $this->postJson('/functions/v1/product-import', ['action' => 'preview', 'file_base64' => base64_encode($csv)])->assertStatus(401);
        $this->send($this->login('manager'), $csv, 'preview')->assertOk();
    }

    public function test_preview_saves_nothing_and_apply_creates_products_with_variant_category_and_image(): void
    {
        $h = $this->login('admin');
        $csv = "Name,SKU,Price,Compare price,Cost price,Stock,Status,Categories,Image URL\n"
            ."Portable Stool,ST-1,\"1,500\",1800,900,12,Active,Stools; Ghost,https://img.example.com/a.jpg\n"
            ."Rack,RK-1,3499,,,5,Inactive,,not-a-link\n";
        $p = $this->send($h, $csv, 'preview')->assertOk()->json();
        $this->assertSame(['create' => 2, 'update' => 0, 'error' => 0], ['create' => $p['create'], 'update' => $p['update'], 'error' => $p['error']]);
        $this->assertSame(0, DB::table('products')->count());
        $this->assertStringContainsString('Ghost', $p['items'][0]['messages'][0]);

        $r = $this->send($h, $csv, 'apply')->assertOk()->json();
        $this->assertTrue($r['saved']);
        $stool = DB::table('products')->where('sku', 'ST-1')->first();
        $this->assertSame('portable-stool', $stool->slug);
        $this->assertEquals(1500, $stool->price);
        $this->assertEquals(900, $stool->cost_price);
        $this->assertSame(12, (int) DB::table('product_variants')->where('product_id', $stool->id)->value('stock'));
        $this->assertTrue(DB::table('product_categories')->where('product_id', $stool->id)->where('category_id', $this->cat)->exists());
        $this->assertSame('https://img.example.com/a.jpg', DB::table('product_images')->where('product_id', $stool->id)->value('image_url'));
        $rack = DB::table('products')->where('sku', 'RK-1')->first();
        $this->assertSame(0, (int) $rack->is_active);
        $this->assertSame(0, DB::table('product_images')->where('product_id', $rack->id)->count());
    }

    public function test_existing_products_are_updated_by_sku_without_touching_stock_or_blank_cells(): void
    {
        $h = $this->login('admin');
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => 'Old name', 'slug' => 'old', 'sku' => 'ST-1', 'price' => 1000, 'compare_price' => 1200, 'cost_price' => 700]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'stock' => 7]);
        $r = $this->send($h, "Name,SKU,Price,Compare price,Stock\nNew name,st-1,1100,,99\n", 'apply')->assertOk()->json();
        $this->assertSame(1, $r['update']);
        $this->assertStringContainsString('Stock count', $r['items'][0]['messages'][0]);
        $p = DB::table('products')->where('id', $id)->first();
        $this->assertSame('New name', $p->name_en);
        $this->assertEquals(1100, $p->price);
        $this->assertEquals(1200, $p->compare_price, 'a blank cell leaves the value alone');
        $this->assertSame('old', $p->slug);
        $this->assertSame(7, (int) DB::table('product_variants')->where('product_id', $id)->value('stock'));
        $this->assertSame(1, DB::table('products')->count());
    }

    public function test_bad_rows_are_reported_and_only_good_rows_are_saved(): void
    {
        $h = $this->login('admin');
        $csv = "Name,SKU,Price,Stock\n,A,10,1\nNoPrice,B,,1\nNegative,C,-5,1\nGood,D,50,2\nDup,D,60,1\nBadStock,E,10,1.5\n";
        $r = $this->send($h, $csv, 'apply')->assertOk()->json();
        $this->assertSame(1, $r['create']);
        $this->assertSame(5, $r['error']);
        $this->assertSame(1, DB::table('products')->count());
        $this->assertSame('Good', DB::table('products')->value('name_en'));
    }

    public function test_same_names_get_unique_slugs_and_the_file_needs_a_name_column(): void
    {
        $h = $this->login('admin');
        $this->send($h, "Name,Price\nStool,10\nStool,20\n", 'apply')->assertOk();
        $this->assertEqualsCanonicalizing(['stool', 'stool-2'], DB::table('products')->pluck('slug')->all());
        $this->send($h, "Title2,Price\nx,1\n", 'preview')->assertStatus(400);
        $this->send($h, '', 'preview')->assertStatus(400);
    }
}
