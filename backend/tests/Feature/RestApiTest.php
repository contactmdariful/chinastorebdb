<?php

namespace Tests\Feature;

use App\Support\Import\SupabaseImportPlan;
use App\Support\Rest\Policy;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The PostgREST-compatible /rest/v1 API, called exactly as supabase-js calls it. */
class RestApiTest extends TestCase
{
    use RefreshDatabase;

    private array $ids = [];

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        $id = fn () => (string) Str::uuid();
        $this->ids = ['p1' => $id(), 'p2' => $id(), 'cat' => $id(), 'cat2' => $id(), 'size' => $id(), 'color' => $id(),
            'v1' => $id(), 'cust' => $id(), 'o1' => $id(), 'o2' => $id(), 'courier' => $id()];
        $i = $this->ids;
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        DB::table('categories')->insert([['id' => $i['cat'], 'name_en' => 'Racks', 'slug' => 'racks'], ['id' => $i['cat2'], 'name_en' => 'Other', 'slug' => 'other']]);
        DB::table('sizes')->insert(['id' => $i['size'], 'name' => '4 Layer']);
        DB::table('colors')->insert(['id' => $i['color'], 'name' => 'Silver']);
        DB::table('products')->insert([
            ['id' => $i['p1'], 'name_en' => 'স্টিলের র‍্যাক', 'slug' => 'rack', 'price' => 3499, 'cost_price' => 2100, 'is_active' => 1, 'created_at' => '2026-11-20 10:00:00'],
            ['id' => $i['p2'], 'name_en' => 'Shoe Box', 'slug' => 'shoe-box', 'price' => 150.5, 'cost_price' => 90, 'is_active' => 0, 'created_at' => '2026-11-21 10:00:00'],
        ]);
        DB::table('product_categories')->insert(['id' => $id(), 'product_id' => $i['p1'], 'category_id' => $i['cat']]);
        DB::table('product_images')->insert([
            ['id' => $id(), 'product_id' => $i['p1'], 'image_url' => 'b.jpg', 'sort_order' => 2],
            ['id' => $id(), 'product_id' => $i['p1'], 'image_url' => 'a.jpg', 'sort_order' => 1],
            ['id' => $id(), 'product_id' => $i['p2'], 'image_url' => 'c.jpg', 'sort_order' => 1],
        ]);
        DB::table('product_variants')->insert(['id' => $i['v1'], 'product_id' => $i['p1'], 'size_id' => $i['size'], 'color_id' => $i['color'], 'stock' => 12]);
        DB::table('customers')->insert(['id' => $i['cust'], 'name' => 'Sebol', 'phone' => '01722442364']);
        DB::table('couriers')->insert(['id' => $i['courier'], 'name' => 'Steadfast', 'code' => 'steadfast', 'api_secret' => 'SECRET']);
        DB::table('orders')->insert([
            ['id' => $i['o1'], 'order_number' => '168', 'customer_id' => $i['cust'], 'customer_name' => 'Sebol', 'customer_phone' => '01722442364',
                'customer_address' => 'Sylhet', 'status' => 'shipped', 'total' => 3499, 'courier_id' => $i['courier'], 'created_at' => '2026-11-22 16:39:39.837969', 'recovery_metadata' => '{"a":1}'],
            ['id' => $i['o2'], 'order_number' => '169', 'customer_id' => $i['cust'], 'customer_name' => 'Rahim', 'customer_phone' => '01800000000',
                'customer_address' => 'Dhaka', 'status' => 'delivered', 'total' => 1500, 'courier_id' => null, 'created_at' => '2026-11-25 10:00:00', 'recovery_metadata' => null],
        ]);
        DB::table('order_items')->insert(['id' => $id(), 'order_id' => $i['o1'], 'product_id' => $i['p1'], 'product_name' => 'Rack', 'product_price' => 3499, 'quantity' => 1, 'total' => 3499]);
        DB::table('site_settings')->insert([
            ['id' => $id(), 'key' => 'site_info', 'value' => '{"name":"Zabely"}'],
            ['id' => $id(), 'key' => 'sms_api_key', 'value' => '"secret"'],
        ]);
    }

    private function staff(string $role = 'staff'): array
    {
        $uid = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $uid, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'role' => $role]);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function anon(): array
    {
        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        return ['apikey' => 'sb_publishable_x', 'Authorization' => 'Bearer sb_publishable_x'];
    }

    private function q(string $table, array $params): string
    {
        $parts = [];
        foreach ($params as $k => $v) {
            foreach ((array) $v as $one) {
                $parts[] = rawurlencode($k).'='.rawurlencode($one);
            }
        }

        return "/rest/v1/$table?".implode('&', $parts);
    }

    public function test_every_table_has_a_policy(): void
    {
        $plan = SupabaseImportPlan::tables();
        $rules = array_keys(Policy::rules());
        sort($plan);
        sort($rules);
        $this->assertSame($plan, $rules);
    }

    public function test_values_look_like_postgrest(): void
    {
        $row = $this->getJson($this->q('orders', ['select' => 'total,created_at,recovery_metadata,order_number', 'order_number' => 'eq.168']), $this->staff())->assertOk()->json(0);
        $this->assertSame(3499, $row['total']);
        $this->assertSame('2026-11-22T16:39:39.837969+00:00', $row['created_at']);
        $this->assertSame(['a' => 1], $row['recovery_metadata']);
        $p = $this->getJson($this->q('products', ['select' => 'price,is_active,name_en', 'slug' => 'eq.shoe-box']), $this->anon())->json(0);
        $this->assertSame(['price' => 150.5, 'is_active' => false, 'name_en' => 'Shoe Box'], $p);
    }

    public function test_cost_price_is_never_public_and_star_skips_it(): void
    {
        $star = $this->getJson($this->q('products', ['select' => '*', 'slug' => 'eq.rack']), $this->staff())->assertOk()->json(0);
        $this->assertArrayNotHasKey('cost_price', $star);
        $this->getJson($this->q('products', ['select' => 'id,cost_price']), $this->anon())->assertStatus(401)->assertJsonPath('code', '42501');
        $this->getJson($this->q('products', ['select' => 'id', 'cost_price' => 'gt.0']), $this->staff())->assertStatus(403);
    }

    public function test_embeds_many_to_one_one_to_many_nested_and_aliases(): void
    {
        $res = $this->getJson($this->q('products', [
            'select' => 'id,name_en,product_images(image_url,sort_order),product_variants(stock,size:sizes(name),color:colors(name)),product_categories(categories(slug))',
            'slug' => 'eq.rack', 'product_images.order' => 'sort_order.asc',
        ]), $this->anon())->assertOk()->json(0);
        $this->assertSame(['a.jpg', 'b.jpg'], array_column($res['product_images'], 'image_url'));
        $this->assertSame(['stock' => 12, 'size' => ['name' => '4 Layer'], 'color' => ['name' => 'Silver']], $res['product_variants'][0]);
        $this->assertSame([['categories' => ['slug' => 'racks']]], $res['product_categories']);

        $orders = $this->getJson($this->q('orders', ['select' => 'order_number,couriers(name),order_items(product_name,quantity)', 'order' => 'order_number.asc']), $this->staff())->json();
        $this->assertSame(['name' => 'Steadfast'], $orders[0]['couriers']);
        $this->assertNull($orders[1]['couriers']);
        $this->assertSame([], $orders[1]['order_items']);

        // Embedding by the foreign-key column, as the order page does (PostgREST allows it).
        $items = $this->getJson($this->q('order_items', ['select' => '*,products:product_id(product_images(image_url))', 'order_id' => 'eq.'.$this->ids['o1']]), $this->staff())->assertOk()->json();
        $this->assertSame('Rack', $items[0]['product_name']);
        $this->assertContains('a.jpg', array_column($items[0]['products']['product_images'], 'image_url'));
        $plain = $this->getJson($this->q('order_items', ['select' => 'product_name,product_id(name_en)', 'order_id' => 'eq.'.$this->ids['o1']]), $this->staff())->assertOk()->json(0);
        $this->assertSame(['name_en' => 'স্টিলের র‍্যাক'], $plain['product_id']);
    }

    public function test_inner_join_filters_parents_and_embedded_limit_per_parent(): void
    {
        $rows = $this->getJson($this->q('products', [
            'select' => 'slug,product_categories!inner(category_id),images:product_images(image_url)',
            'product_categories.category_id' => 'eq.'.$this->ids['cat'], 'images.order' => 'sort_order.asc', 'images.limit' => '1',
        ]), $this->anon())->assertOk()->json();
        $this->assertCount(1, $rows);
        $this->assertSame('rack', $rows[0]['slug']);
        $this->assertSame([['image_url' => 'a.jpg']], $rows[0]['images']);
    }

    public function test_filters_or_in_not_is_ilike_and_dates(): void
    {
        $h = $this->staff();
        $n = fn (array $p) => array_column($this->getJson($this->q('orders', $p + ['select' => 'order_number', 'order' => 'order_number.asc']), $h)->assertOk()->json(), 'order_number');
        $this->assertSame(['168'], $n(['created_at' => ['gte' => 'gte.2026-11-22T00:00:00.000Z', 'lt' => 'lt.2026-11-23T00:00:00.000Z']]));
        $this->assertSame(['169'], $n(['status' => 'in.(delivered,returned)']));
        $this->assertSame(['168'], $n(['status' => 'not.in.(delivered,returned)']));
        $this->assertSame(['169'], $n(['courier_id' => 'is.null']));
        $this->assertSame(['168'], $n(['courier_id' => 'not.is.null']));
        $this->assertSame(['169'], $n(['or' => '(customer_name.ilike.*RAH*,customer_phone.eq.01900000000)']));
        $this->assertSame(['168', '169'], $n(['or' => '(status.eq.shipped,and(status.eq.delivered,total.gt.1000))']));
        $this->assertSame(['168'], $n(['is_deleted' => 'eq.false', 'total' => 'gte.3000']));
    }

    public function test_count_range_head_and_single(): void
    {
        $h = $this->staff();
        $res = $this->withHeaders($h + ['Prefer' => 'count=exact'])->getJson($this->q('orders', ['select' => 'id', 'limit' => '1', 'offset' => '1']));
        $res->assertOk()->assertHeader('Content-Range', '1-1/2');
        $this->call('HEAD', $this->q('orders', ['select' => 'id']), [], [], [], $this->transformHeadersToServerVars($h + ['Prefer' => 'count=exact']))
            ->assertHeader('Content-Range', '0-1/2');

        $one = $this->get($this->q('orders', ['select' => 'order_number', 'order_number' => 'eq.168']), $h + ['Accept' => 'application/vnd.pgrst.object+json']);
        $one->assertOk()->assertExactJson(['order_number' => '168']);
        $this->get($this->q('orders', ['select' => 'id']), $h + ['Accept' => 'application/vnd.pgrst.object+json'])
            ->assertStatus(406)->assertJsonPath('code', 'PGRST116');
    }

    public function test_rls_anon_sees_no_orders_and_only_public_settings(): void
    {
        $this->getJson($this->q('orders', ['select' => '*']), $this->anon())->assertOk()->assertExactJson([]);
        $keys = array_column($this->getJson($this->q('site_settings', ['select' => 'key']), $this->anon())->json(), 'key');
        $this->assertSame(['site_info'], $keys);
        $this->getJson($this->q('couriers', ['select' => 'api_secret']), $this->anon())->assertExactJson([]);
        $this->getJson($this->q('order_sms_jobs', ['select' => '*']), $this->staff())->assertExactJson([]);
    }

    public function test_public_insert_checks_and_denials(): void
    {
        $this->postJson('/rest/v1/customers', ['name' => 'New', 'phone' => '01711111111'], $this->anon())->assertStatus(201);
        $this->postJson('/rest/v1/customers', ['name' => 'New', 'phone' => '12'], $this->anon())->assertStatus(401)->assertJsonPath('code', '42501');
        $this->postJson('/rest/v1/orders', ['customer_id' => $this->ids['cust'], 'customer_name' => 'x', 'customer_phone' => '0', 'customer_address' => 'x'], $this->anon())->assertStatus(401);
        $this->postJson('/rest/v1/customers', ['name' => 'New', 'phone' => '01711111111', 'nope' => 1], $this->anon())->assertStatus(400)->assertJsonPath('code', 'PGRST204');
    }

    public function test_staff_update_returns_representation_and_bumps_revision(): void
    {
        $h = $this->staff() + ['Prefer' => 'return=representation'];
        $res = $this->withHeaders($h)->patchJson($this->q('products', ['slug' => 'eq.rack', 'select' => 'slug,price,is_active']), ['price' => 3299, 'is_active' => true]);
        $res->assertOk()->assertExactJson([['slug' => 'rack', 'price' => 3299, 'is_active' => true]]);
        $this->assertSame(2, (int) DB::table('storefront_revision')->value('rev'));
        $this->assertNotNull(DB::table('products')->where('slug', 'rack')->value('updated_at'));

        $this->flushHeaders();
        $this->patchJson('/rest/v1/products', ['price' => 1], $this->staff('admin'))->assertStatus(400)->assertJsonPath('code', '21000');
        $this->patchJson($this->q('products', ['slug' => 'eq.rack']), ['price' => 1], $this->anon())->assertNoContent();
        $this->assertSame('3299.00', DB::table('products')->where('slug', 'rack')->value('price'));
    }

    public function test_upsert_merge_and_delete_with_representation(): void
    {
        $h = $this->staff();
        $this->withHeaders($h + ['Prefer' => 'resolution=merge-duplicates,return=representation'])
            ->postJson($this->q('site_settings', ['on_conflict' => 'key', 'select' => 'key,value']), ['key' => 'site_info', 'value' => ['name' => 'ChinaStoreBD']])
            ->assertStatus(201)->assertExactJson([['key' => 'site_info', 'value' => ['name' => 'ChinaStoreBD']]]);
        $this->assertSame(2, DB::table('site_settings')->count());

        $this->withHeaders($h + ['Prefer' => 'return=representation'])->deleteJson($this->q('product_images', ['image_url' => 'eq.c.jpg']))
            ->assertOk()->assertJsonPath('0.image_url', 'c.jpg');
        $this->assertSame(2, DB::table('product_images')->count());
        $this->deleteJson($this->q('orders', ['status' => 'eq.shipped']), [], $this->anon())->assertNoContent();
        $this->assertSame(2, DB::table('orders')->count());
        // Staff cannot delete orders either (soft delete only)
        $this->deleteJson($this->q('orders', ['status' => 'eq.shipped']), [], $h)->assertStatus(403)->assertJsonPath('code', '42501');
        $this->assertSame(2, DB::table('orders')->count());
    }

    public function test_public_review_uses_column_default_rating_and_delete_never_returns_hidden_columns(): void
    {
        // rating omitted → default 5 passes the 1..5 check, like Supabase's WITH CHECK after defaults
        $this->postJson('/rest/v1/product_reviews', ['product_id' => $this->ids['p1'], 'customer_name' => 'Rahim', 'customer_phone' => '01700000000'], $this->anon())->assertStatus(201);
        $this->assertSame(5, (int) DB::table('product_reviews')->value('rating'));

        $h = $this->staff() + ['Prefer' => 'return=representation'];
        $res = $this->deleteJson($this->q('product_reviews', ['customer_name' => 'eq.Rahim']), [], $h)->assertOk()->json(0);
        $this->assertArrayNotHasKey('customer_phone', $res);
        $this->flushHeaders();
        $this->deleteJson($this->q('products', ['slug' => 'eq.shoe-box', 'select' => 'slug,cost_price']), [], $this->staff() + ['Prefer' => 'return=representation'])
            ->assertStatus(403);
        $this->assertSame(1, DB::table('products')->where('slug', 'shoe-box')->count()); // rolled back
    }

    public function test_insert_many_with_defaults(): void
    {
        $h = $this->staff() + ['Prefer' => 'return=representation,missing=default'];
        $res = $this->withHeaders($h)->postJson($this->q('expenses', ['columns' => '"amount","description"', 'select' => 'amount,expense_date,is_paid']),
            [['amount' => 500, 'description' => 'Ads'], ['amount' => 250.75]]);
        $res->assertStatus(201)->assertJsonCount(2)->assertJsonPath('0.is_paid', true)->assertJsonPath('1.amount', 250.75);
        $this->assertSame(now('Asia/Dhaka')->toDateString(), $res->json('0.expense_date'));
    }

    public function test_json_path_selects(): void
    {
        DB::table('orders')->where('order_number', '168')->update(['recovery_metadata' => '{"a":1,"user":{"ph":["h1"],"ok":true},"list":[5,6]}']);
        $h = $this->staff();
        $r = $this->getJson($this->q('orders', ['select' => 'order_number,a:recovery_metadata->a,t:recovery_metadata->>a,has_phone:recovery_metadata->user->ph,recovery_metadata->user->>ok,recovery_metadata->list->>-1,recovery_metadata->>nope', 'order_number' => 'eq.168']), $h)->assertOk();
        $this->assertSame([['order_number' => '168', 'a' => 1, 't' => '1', 'has_phone' => ['h1'], 'ok' => 'true', '-1' => '6', 'nope' => null]], $r->json());
        $r = $this->getJson($this->q('orders', ['select' => 'ph:recovery_metadata->user->ph', 'order_number' => 'eq.169']), $h)->assertOk();
        $this->assertSame([['ph' => null]], $r->json());
        $this->getJson($this->q('orders', ['select' => 'nosuch->a']), $h)->assertStatus(400);
    }

    public function test_json_path_filters_like_the_meta_token_check(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_secrets', 'value' => '{"capi_access_token":"EAAG123"}']);
        $h = $this->staff('admin');
        $check = fn () => $this->getJson($this->q('site_settings', ['select' => 'updated_at', 'key' => 'eq.meta_tracking_secrets',
            'value->>capi_access_token' => ['not.is.null', 'neq.']]), $h);
        $this->assertCount(1, $check()->assertOk()->json());
        DB::table('site_settings')->where('key', 'meta_tracking_secrets')->update(['value' => '{"capi_access_token":""}']);
        $this->assertCount(0, $check()->assertOk()->json());
        DB::table('site_settings')->where('key', 'meta_tracking_secrets')->update(['value' => '{"capi_access_token":null}']);
        $this->assertCount(0, $check()->assertOk()->json());
        DB::table('site_settings')->where('key', 'meta_tracking_secrets')->update(['value' => '{}']);
        $this->assertCount(0, $check()->assertOk()->json());

        // nested path and "eq" on orders
        DB::table('orders')->where('order_number', '168')->update(['recovery_metadata' => '{"src":{"ch":"fb"}}']);
        $r = $this->getJson($this->q('orders', ['select' => 'order_number', 'recovery_metadata->src->>ch' => 'eq.fb']), $h)->assertOk();
        $this->assertSame([['order_number' => '168']], $r->json());
        $this->getJson($this->q('orders', ['select' => 'order_number', "recovery_metadata->>a'b" => 'eq.x']), $h)->assertStatus(400);
        // the secrets row stays invisible to visitors
        $this->assertSame([], $this->getJson($this->q('site_settings', ['select' => 'key', 'key' => 'eq.meta_tracking_secrets']), $this->anon())->json());
    }
}
