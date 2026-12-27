<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Offer rules (cart discount steps, free delivery): the quote the checkout shows and the price the server charges. */
class OffersTest extends TestCase
{
    use RefreshDatabase;

    private string $rack;

    private int $n = 10;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->rack = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->rack, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 3499, 'cost_price' => 2100]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->rack, 'stock' => 50]);
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['apikey' => 'pk', 'Authorization' => 'Bearer '.$token];
    }

    private function save(array $h, array $over = [])
    {
        return $this->postJson('/rest/v1/rpc/admin_offer_save', array_merge([
            '_name' => 'Big cart discount', '_type' => 'cart_discount',
            '_config' => ['tiers' => [['min' => 5000, 'kind' => 'percent', 'value' => 5], ['min' => 9000, 'kind' => 'amount', 'value' => 900]]],
        ], $over), $h);
    }

    private function quote(float $subtotal, ?string $zone = 'inside_dhaka', bool $coupon = false): array
    {
        return $this->postJson('/rest/v1/rpc/public_offer_quote', ['_subtotal' => $subtotal, '_zone' => $zone, '_has_coupon' => $coupon], ['apikey' => 'pk'])->assertOk()->json();
    }

    private function place(array $over = [])
    {
        $this->app['auth']->forgetGuards();
        $body = array_merge([
            'request_id' => (string) Str::uuid(), 'name' => 'Sebol Ahmed', 'phone' => '01722-4424'.str_pad((string) ++$this->n, 2, '0', STR_PAD_LEFT), 'address' => 'House 12, Road 5, Dhanmondi, Dhaka',
            'notes' => null, 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $this->rack, 'quantity' => 2, 'size' => null, 'color' => null]], 'device_id' => 'dev-'.Str::random(5),
            'requires_advance_payment' => false, 'advance_payment_amount' => 0, 'risk_score' => 10, 'is_flagged' => false,
        ], $over);

        return $this->call('POST', '/functions/v1/place-order', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_APIKEY' => 'pk', 'REMOTE_ADDR' => '203.0.113.9'], json_encode($body));
    }

    public function test_without_offers_nothing_changes(): void
    {
        $this->assertEquals(0, $this->quote(6998)['discount']);
        $j = $this->place()->assertOk()->json();
        $this->assertSame([6998, 80, 6998 + 80, 0], [$j['subtotal'], $j['shippingCost'], $j['total'], $j['discount']]);
    }

    public function test_only_managers_and_admins_save_and_input_is_checked(): void
    {
        $this->save($this->user('staff'))->assertStatus(400);
        $admin = $this->user('admin');
        $this->save($admin, ['_config' => ['tiers' => []]])->assertStatus(400);
        $this->save($admin, ['_config' => ['tiers' => [['min' => 1000, 'kind' => 'percent', 'value' => 95]]]])->assertStatus(400);
        $this->save($admin, ['_config' => ['tiers' => [['min' => 1000, 'kind' => 'amount', 'value' => 1000]]]])->assertStatus(400);
        $this->save($admin, ['_name' => 'x'])->assertStatus(400);
        $this->save($admin, ['_type' => 'free_shipping', '_config' => ['min' => 0]])->assertStatus(400);
        $this->save($admin)->assertOk()->assertJsonPath('success', true);
        $this->assertSame(1, DB::table('offers')->count());
    }

    public function test_cart_discount_picks_the_best_step_and_the_server_charges_it(): void
    {
        $this->save($this->user('manager'))->assertOk();
        $q = $this->quote(4000);
        $this->assertEquals(0, $q['discount']);
        $this->assertEquals(1000, $q['next']['remaining']);
        $this->assertSame('discount', $q['next']['kind']);
        $this->assertEquals(349, $this->quote(6998)['discount']);   // 5% of 6998, whole taka
        $this->assertEquals(900, $this->quote(9500)['discount']);   // the ৳900 step beats 5% of 9500 = 475
        $this->assertSame('Big cart discount', $this->quote(6998)['discount_name']);

        $j = $this->place()->assertOk()->json();                    // 2 × 3499 = 6998
        $this->assertSame([349, 6998 + 80 - 349], [$j['discount'], $j['total']]);
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame(['349.00', 'Offer Big cart discount'], [$o->discount_amount, $o->discount_note]);
        $this->assertNull($j['couponCode']);
        $use = DB::table('offer_uses')->where('order_id', $j['orderId'])->first();
        $this->assertSame(['349.00', 0], [$use->discount, (int) $use->free_shipping]);

        // Below the first step: no discount and no use recorded.
        $small = $this->place(['items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertSame(0, $small['discount']);
        $this->assertSame(1, DB::table('offer_uses')->count());
    }

    public function test_free_delivery_from_an_amount_and_for_one_area(): void
    {
        $admin = $this->user('admin');
        $this->save($admin, ['_name' => 'Free delivery', '_type' => 'free_shipping', '_config' => ['min' => 6000, 'zone' => 'all']])->assertOk();
        $q = $this->quote(3499);
        $this->assertFalse($q['free_shipping']);
        $this->assertEquals(2501, $q['next']['remaining']);
        $this->assertSame('free_shipping', $q['next']['kind']);
        $this->assertTrue($this->quote(6998)['free_shipping']);

        $j = $this->place()->assertOk()->json();
        $this->assertSame([0, 6998], [$j['shippingCost'], $j['total']]);
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame('Free delivery Free delivery', $o->discount_note);
        $this->assertNull($o->discount_amount);
        $this->assertSame(1, (int) DB::table('offer_uses')->where('order_id', $j['orderId'])->value('free_shipping'));

        // An offer for outside Dhaka only does nothing inside Dhaka.
        DB::table('offers')->update(['is_active' => 0]);
        $this->save($admin, ['_name' => 'Outside only', '_type' => 'free_shipping', '_config' => ['min' => 1000, 'zone' => 'outside_dhaka']])->assertOk();
        $this->assertFalse($this->quote(6998, 'inside_dhaka')['free_shipping']);
        $this->assertTrue($this->quote(6998, 'outside_dhaka')['free_shipping']);
        $this->assertFalse($this->quote(6998, null)['free_shipping']);
    }

    public function test_coupon_wins_unless_the_offer_may_stack(): void
    {
        $admin = $this->user('admin');
        $this->save($admin)->assertOk();
        DB::table('coupons')->insert(['id' => (string) Str::uuid(), 'code' => 'EID10', 'discount_type' => 'percent', 'value' => 10, 'max_discount' => 500, 'is_active' => 1]);
        $this->assertEquals(0, $this->quote(6998, 'inside_dhaka', true)['discount']);
        $j = $this->place(['coupon_code' => 'EID10'])->assertOk()->json();
        $this->assertSame([500, 'EID10'], [$j['discount'], $j['couponCode']]);
        $this->assertSame('Coupon EID10', DB::table('orders')->where('id', $j['orderId'])->value('discount_note'));

        DB::table('offers')->update(['stack_coupon' => 1]);
        $this->assertEquals(349, $this->quote(6998, 'inside_dhaka', true)['discount']);
        $j = $this->place(['coupon_code' => 'EID10'])->assertOk()->json();
        $this->assertSame([849, 'EID10'], [$j['discount'], $j['couponCode']]);
        $this->assertSame('Coupon EID10 + Offer Big cart discount', DB::table('orders')->where('id', $j['orderId'])->value('discount_note'));
        // The coupon list still counts that order.
        $list = $this->postJson('/rest/v1/rpc/admin_coupons', [], $admin)->assertOk()->json();
        $this->assertSame(2, $list[0]['orders']);
    }

    public function test_switched_off_and_expired_offers_do_nothing(): void
    {
        $admin = $this->user('admin');
        $this->save($admin)->assertOk();
        $id = DB::table('offers')->value('id');
        DB::table('offers')->where('id', $id)->update(['is_active' => 0]);
        $this->assertEquals(0, $this->quote(6998)['discount']);
        DB::table('offers')->where('id', $id)->update(['is_active' => 1, 'ends_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s')]);
        $this->assertEquals(0, $this->quote(6998)['discount']);
        DB::table('offers')->where('id', $id)->update(['ends_at' => null, 'starts_at' => now('UTC')->addHour()->format('Y-m-d H:i:s')]);
        $this->assertEquals(0, $this->quote(6998)['discount']);
        DB::table('offers')->where('id', $id)->update(['starts_at' => now('UTC')->subHour()->format('Y-m-d H:i:s')]);
        $this->assertEquals(349, $this->quote(6998)['discount']);
    }

    public function test_the_report_counts_uses_and_money_given(): void
    {
        $admin = $this->user('admin');
        $this->save($admin)->assertOk();
        $this->place()->assertOk();
        $this->place(['items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk();
        $r = $this->postJson('/rest/v1/rpc/admin_offers', ['_days' => 30], $admin)->assertOk()->json();
        $this->assertSame(1, $r['offers'][0]['uses']);
        $this->assertEquals(349, $r['offers'][0]['discount_given']);
        $this->assertEquals(6998 + 80 - 349, $r['offers'][0]['aov']);
        $this->assertEquals(3499 + 80, $r['baseline_aov']);
    }
    private function bumpProduct(int $stock = 20, string $slug = 'cover'): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => 'Cover', 'slug' => $slug, 'price' => 399, 'cost_price' => 150]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'stock' => $stock]);

        return $id;
    }

    private function saveBump(array $admin, string $product, array $over = [])
    {
        return $this->save($admin, array_merge(['_name' => 'Cover add-on', '_type' => 'order_bump',
            '_config' => ['product_id' => $product, 'price' => 99, 'headline' => 'Add a cover for 99', 'min' => 0]], $over));
    }

    public function test_bump_is_validated_when_saved(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->saveBump($admin, 'not-a-uuid')->assertStatus(400);
        $this->saveBump($admin, (string) Str::uuid())->assertStatus(400);
        $this->saveBump($admin, $cover, ['_config' => ['product_id' => $cover, 'price' => 0]])->assertStatus(400);
        $many = $this->bumpProduct(5, 'many');
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $many, 'stock' => 5]);
        $this->saveBump($admin, $many)->assertStatus(400);
        $this->saveBump($admin, $cover)->assertOk();
    }

    public function test_bump_is_shown_priced_and_charged_by_the_server_only_when_ticked(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->saveBump($admin, $cover)->assertOk();
        $offerId = DB::table('offers')->value('id');
        $q = $this->postJson('/rest/v1/rpc/public_order_bump', ['_product_ids' => [$this->rack], '_subtotal' => 3499], ['apikey' => 'pk'])->assertOk()->json();
        $this->assertSame([$offerId, $cover, 99, 399], [$q['offer_id'], $q['product_id'], (int) $q['price'], (int) $q['regular_price']]);
        // already in the cart: nothing to offer
        $this->assertSame('null', $this->postJson('/rest/v1/rpc/public_order_bump', ['_product_ids' => [$cover], '_subtotal' => 399], ['apikey' => 'pk'])->assertOk()->getContent());

        $plain = $this->place()->assertOk()->json();
        $this->assertEquals(6998, $plain['subtotal']);
        $this->assertSame(0, DB::table('offer_uses')->count());

        $j = $this->place(['bump_offer_id' => $offerId, 'items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(3499 + 99, $j['subtotal']);
        $this->assertEquals(3499 + 99 + 80, $j['total']);
        $line = DB::table('order_items')->where('order_id', $j['orderId'])->where('product_id', $cover)->first();
        $this->assertSame([1, 99.0], [(int) $line->quantity, (float) $line->product_price]);
        $this->assertSame(19, (int) DB::table('product_variants')->where('product_id', $cover)->value('stock'));
        $this->assertSame(1, DB::table('offer_uses')->where('offer_id', $offerId)->count());
    }

    public function test_bump_is_ignored_when_not_valid_and_not_offered_when_out_of_stock(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct(0);
        $this->saveBump($admin, $cover)->assertOk();
        $offerId = DB::table('offers')->value('id');
        $this->assertSame('null', $this->postJson('/rest/v1/rpc/public_order_bump', ['_product_ids' => [$this->rack], '_subtotal' => 3499], ['apikey' => 'pk'])->assertOk()->getContent());
        // out of stock, a made-up id, and a different offer id: the order is just the cart
        $j = $this->place(['bump_offer_id' => $offerId, 'items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(3499, $j['subtotal']);
        $j = $this->place(['bump_offer_id' => (string) Str::uuid(), 'items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(3499, $j['subtotal']);
        $this->assertSame(0, DB::table('order_items')->where('product_id', $cover)->count());
    }

    public function test_bump_minimum_cart_and_cart_discount_count_the_add_on(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->saveBump($admin, $cover, ['_config' => ['product_id' => $cover, 'price' => 99, 'min' => 5000]])->assertOk();
        $offerId = DB::table('offers')->value('id');
        $this->assertSame('null', $this->postJson('/rest/v1/rpc/public_order_bump', ['_product_ids' => [$this->rack], '_subtotal' => 3499], ['apikey' => 'pk'])->assertOk()->getContent());
        $this->postJson('/rest/v1/rpc/public_order_bump', ['_product_ids' => [$this->rack], '_subtotal' => 6998], ['apikey' => 'pk'])->assertOk()->assertJsonPath('product_id', $cover);
        $this->save($admin)->assertOk(); // 5% from 5000
        $j = $this->place(['bump_offer_id' => $offerId])->assertOk()->json();
        $this->assertEquals(6998 + 99, $j['subtotal']);
        $this->assertEquals(floor((6998 + 99) * 5 / 100), $j['discount']);
    }
    private function rule(array $admin, string $type, array $config, array $over = [])
    {
        return $this->save($admin, array_merge(['_name' => 'Rule', '_type' => $type, '_config' => $config], $over));
    }

    public function test_product_rules_are_validated_when_saved(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 0, 'get_product_id' => $this->rack, 'get_qty' => 1])->assertStatus(400);
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => 'nope', 'buy_qty' => 1, 'get_product_id' => $this->rack, 'get_qty' => 1])->assertStatus(400);
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 1, 'get_product_id' => $this->rack, 'get_qty' => 1, 'percent' => 150])->assertStatus(400);
        $this->rule($admin, 'bundle', ['items' => [['product_id' => $this->rack, 'qty' => 1]], 'price' => 500])->assertStatus(400); // 1 item in total
        $this->rule($admin, 'bundle', ['items' => [['product_id' => $this->rack, 'qty' => 1], ['product_id' => $this->rack, 'qty' => 1]], 'price' => 500])->assertStatus(400); // same product twice
        $this->rule($admin, 'bundle', ['items' => [['product_id' => $this->rack, 'qty' => 1], ['product_id' => $cover, 'qty' => 1]], 'price' => 0])->assertStatus(400);
        $this->rule($admin, 'bundle', ['items' => [['product_id' => $this->rack, 'qty' => 1], ['product_id' => $cover, 'qty' => 1]], 'price' => 3000])->assertOk();
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 2, 'get_product_id' => $this->rack, 'get_qty' => 1])->assertOk();
    }

    public function test_buy_two_get_one_free_of_the_same_product(): void
    {
        $admin = $this->user('admin');
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 2, 'get_product_id' => $this->rack, 'get_qty' => 1, 'percent' => 100], ['_name' => 'Buy 2 get 1'])->assertOk();
        $line = fn (int $q) => [['product_id' => $this->rack, 'unit_price' => 3499, 'quantity' => $q]];
        $quote = fn (int $q) => $this->postJson('/rest/v1/rpc/public_offer_quote', ['_subtotal' => 3499 * $q, '_zone' => 'inside_dhaka', '_has_coupon' => false, '_lines' => $line($q)], ['apikey' => 'pk'])->assertOk()->json();
        $this->assertEquals(0, $quote(2)['discount']);
        $this->assertEquals(3499, $quote(3)['discount']);
        $this->assertEquals(3499, $quote(5)['discount']);
        $this->assertEquals(6998, $quote(6)['discount']);
        $this->assertSame('Buy 2 get 1', $quote(3)['discount_name']);

        $j = $this->place(['items' => [['product_id' => $this->rack, 'quantity' => 3, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(3499 * 3, $j['subtotal']);
        $this->assertEquals(3499, $j['discount']);
        $this->assertEquals(3499 * 2 + 80, $j['total']);
        $o = DB::table('orders')->where('id', $j['orderId'])->first();
        $this->assertSame('Offer Buy 2 get 1', $o->discount_note);
        $this->assertSame(1, DB::table('offer_uses')->where('order_id', $j['orderId'])->count());
    }

    public function test_buy_one_product_get_another_at_half_price(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 1, 'get_product_id' => $cover, 'get_qty' => 1, 'percent' => 50])->assertOk();
        $j = $this->place(['items' => [['product_id' => $this->rack, 'quantity' => 1, 'size' => null, 'color' => null], ['product_id' => $cover, 'quantity' => 1, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(3499 + 399, $j['subtotal']);
        $this->assertEquals(199, $j['discount']); // half of 399, down to whole taka
        // only the cover: nothing to buy first
        $j2 = $this->place(['items' => [['product_id' => $cover, 'quantity' => 2, 'size' => null, 'color' => null]]])->assertOk()->json();
        $this->assertEquals(0, $j2['discount']);
    }

    public function test_bundle_price_counts_whole_sets_and_the_better_discount_wins(): void
    {
        $admin = $this->user('admin');
        $cover = $this->bumpProduct();
        $this->rule($admin, 'bundle', ['items' => [['product_id' => $this->rack, 'qty' => 1], ['product_id' => $cover, 'qty' => 2]], 'price' => 3500], ['_name' => 'Rack + 2 covers'])->assertOk();
        $cart = fn (int $r, int $c) => ['items' => [['product_id' => $this->rack, 'quantity' => $r, 'size' => null, 'color' => null], ['product_id' => $cover, 'quantity' => $c, 'size' => null, 'color' => null]]];
        $j = $this->place($cart(1, 2))->assertOk()->json();
        $this->assertEquals(3499 + 798, $j['subtotal']);
        $this->assertEquals(3499 + 798 - 3500, $j['discount']); // 797
        $j = $this->place($cart(1, 1))->assertOk()->json();
        $this->assertEquals(0, $j['discount']); // one cover is not a full bundle
        $j = $this->place($cart(2, 5))->assertOk()->json();
        $this->assertEquals(2 * (3499 + 798 - 3500), $j['discount']); // two whole sets
        // a bigger cart step beats the bundle: the two never add up
        $this->save($admin, ['_name' => 'Big step', '_config' => ['tiers' => [['min' => 5000, 'kind' => 'amount', 'value' => 2000]]]])->assertOk();
        $j = $this->place($cart(2, 5))->assertOk()->json();
        $this->assertEquals(2000, $j['discount']);
    }

    public function test_product_rules_do_not_stack_with_a_coupon_unless_allowed(): void
    {
        $admin = $this->user('admin');
        DB::table('coupons')->insert(['id' => (string) Str::uuid(), 'code' => 'TAKA100', 'discount_type' => 'fixed', 'value' => 100, 'is_active' => 1]);
        $this->rule($admin, 'buy_x_get_y', ['buy_product_id' => $this->rack, 'buy_qty' => 1, 'get_product_id' => $this->rack, 'get_qty' => 1, 'percent' => 100])->assertOk();
        $items = [['product_id' => $this->rack, 'quantity' => 2, 'size' => null, 'color' => null]];
        $j = $this->place(['items' => $items, 'coupon_code' => 'TAKA100'])->assertOk()->json();
        $this->assertEquals(100, $j['discount']); // the coupon wins
        DB::table('offers')->update(['stack_coupon' => 1]);
        $j = $this->place(['items' => $items, 'coupon_code' => 'TAKA100'])->assertOk()->json();
        $this->assertEquals(100 + 3499, $j['discount']);
    }
}
