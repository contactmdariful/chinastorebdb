<?php

namespace Tests\Feature;

use App\Support\Courier\CourierApi;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /functions/v1/courier: booking and tracking with Steadfast, Pathao and RedX (all faked). */
class CourierTest extends TestCase
{
    use RefreshDatabase;

    private string $order;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        foreach ([['steadfast', 'SF-KEY', 'SF-SECRET'], ['pathao', 'client-id', 'client-secret'], ['redx', 'RX-TOKEN', null]] as [$code, $key, $secret]) {
            DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => ucfirst($code), 'code' => $code, 'api_key' => $key, 'api_secret' => $secret, 'is_active' => 1]);
        }
        DB::table('couriers')->where('code', 'pathao')->update(['settings' => json_encode(['username' => 'm@example.com', 'password' => 'pw', 'store_id' => '99'])]);
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678']);
        $this->order = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $this->order, 'order_number' => '185', 'customer_id' => $customer, 'customer_name' => 'Rahim',
            'customer_phone' => '8801712345678', 'customer_address' => 'Mirpur', 'shipping_zone' => 'inside_dhaka', 'status' => 'confirmed',
            'subtotal' => 1000, 'total' => 1060, 'notes' => 'Call before delivery']);
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function book(array $over = [], ?array $h = null)
    {
        return $this->postJson('/functions/v1/courier/create-consignment', array_merge(['order_id' => $this->order, 'courier_code' => 'Steadfast',
            'recipient_name' => 'Rahim', 'recipient_phone' => '8801712345678', 'recipient_address' => 'Mirpur', 'amount_to_collect' => 1060,
            'special_instruction' => 'from the client: ignored'], $over), $h ?? $this->user('manager'));
    }

    public function test_steadfast_booking_marks_the_order_shipped(): void
    {
        Http::fake(['portal.packzy.com/*' => Http::response(['status' => 200, 'consignment' => ['consignment_id' => 1234567, 'tracking_code' => 'SFR9']])]);
        $this->book()->assertOk()->assertExactJson(['success' => true, 'consignment_id' => '1234567', 'tracking_code' => 'SFR9', 'courier' => 'Steadfast']);
        Http::assertSent(fn (HttpRequest $r) => $r->url() === 'https://portal.packzy.com/api/v1/create_order'
            && $r->hasHeader('Api-Key', 'SF-KEY') && $r->hasHeader('Secret-Key', 'SF-SECRET')
            && $r['invoice'] === '185' && $r['recipient_phone'] === '01712345678' && $r['cod_amount'] === 1060
            && $r['note'] === 'Call before delivery');
        $o = DB::table('orders')->where('id', $this->order)->first();
        $this->assertSame(['shipped', '1234567', 'SFR9', 'steadfast'],
            [$o->status, $o->consignment_id, $o->tracking_code, DB::table('couriers')->where('id', $o->courier_id)->value('code')]);
        $this->assertTrue(DB::table('order_events')->where('order_id', $this->order)->exists()); // status change logged by the trigger port
    }

    public function test_steadfast_gets_our_order_number_as_invoice_and_it_is_remembered(): void
    {
        Http::fake(['portal.packzy.com/*' => Http::response(['status' => 200, 'consignment' => ['consignment_id' => 55, 'tracking_code' => 'T55']])]);
        $this->book()->assertOk();
        $this->assertSame('185', DB::table('orders')->where('id', $this->order)->value('courier_invoice'));
        // Booking the same order again must not repeat the invoice the courier already has.
        $this->book()->assertOk();
        $again = DB::table('orders')->where('id', $this->order)->value('courier_invoice');
        $this->assertMatchesRegularExpression('/^185-\d{1,5}$/', $again);
    }

    public function test_cod_is_the_saved_total_minus_a_paid_advance(): void
    {
        DB::table('orders')->where('id', $this->order)->update(['advance_payment_status' => 'paid', 'advance_payment_amount' => 60]);
        Http::fake(['portal.packzy.com/*' => Http::response(['consignment' => ['consignment_id' => 2, 'tracking_code' => 'T2']])]);
        $this->book(['amount_to_collect' => 99999])->assertOk();
        Http::assertSent(fn (HttpRequest $r) => $r['cod_amount'] === 1000);
    }

    public function test_incomplete_recovery_notes_never_reach_the_courier(): void
    {
        DB::table('orders')->where('id', $this->order)->update(['notes' => json_encode(['cart_data' => [], 'source' => 'abandoned_checkout', 'customer_note' => ' Gate 2 '])]);
        Http::fake(['portal.packzy.com/*' => Http::response(['consignment' => ['consignment_id' => 1, 'tracking_code' => 'T']])]);
        $this->book()->assertOk();
        Http::assertSent(fn (HttpRequest $r) => $r['note'] === 'Gate 2');
        DB::table('orders')->where('id', $this->order)->update(['notes' => json_encode(['source' => 'abandoned_checkout'])]);
        $this->book()->assertOk();
        Http::assertSent(fn (HttpRequest $r) => $r['note'] === '');
    }

    public function test_steadfast_errors_are_explained(): void
    {
        Http::fake(['portal.packzy.com/*' => Http::response('<!DOCTYPE html><h1>502</h1>', 502)]);
        $this->book()->assertStatus(500)->assertJson(['error' => 'Steadfast server error (HTTP 502). সার্ভার সাময়িকভাবে অনুপলব্ধ — কিছুক্ষণ পরে আবার চেষ্টা করুন।']);
        $this->assertSame('confirmed', DB::table('orders')->where('id', $this->order)->value('status'));
    }

    public function test_pathao_logs_in_with_the_password_grant_and_books(): void
    {
        Http::fake([
            'api-hermes.pathao.com/aladdin/api/v1/issue-token' => Http::response(['access_token' => 'PT']),
            'api-hermes.pathao.com/aladdin/api/v1/orders' => Http::response(['data' => ['consignment_id' => 'DL2511PA', 'delivery_fee' => 80]]),
        ]);
        $this->book(['courier_code' => 'pathao'])->assertOk()->assertJson(['consignment_id' => 'DL2511PA', 'tracking_code' => 'DL2511PA']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/issue-token') && $r['grant_type'] === 'password'
            && $r['client_id'] === 'client-id' && $r['username'] === 'm@example.com' && $r['password'] === 'pw');
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/orders') && $r->hasHeader('Authorization', 'Bearer PT')
            && $r['store_id'] === 99 && $r['delivery_type'] === 48 && $r['item_weight'] === 0.5 && $r['amount_to_collect'] === 1060
            && $r['merchant_order_id'] === $this->order && $r['recipient_phone'] === '01712345678' && ! isset($r['recipient_city']));
        $this->assertSame('80.00', (string) DB::table('orders')->where('id', $this->order)->value('courier_charge'));
    }

    public function test_pathao_gets_a_city_only_together_with_its_zone(): void
    {
        Http::fake([
            'api-hermes.pathao.com/aladdin/api/v1/issue-token' => Http::response(['access_token' => 'PT']),
            'api-hermes.pathao.com/aladdin/api/v1/orders' => Http::response(['data' => ['consignment_id' => 'DL1']]),
        ]);
        $h = $this->user('admin');
        $this->book(['courier_code' => 'pathao', 'location' => ['city_id' => '1']], $h)->assertOk();
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/orders') && ! isset($r['recipient_city']));
        $this->book(['courier_code' => 'pathao', 'location' => ['city_id' => '1', 'zone_id' => '298']], $h)->assertOk();
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/orders') && ($r['recipient_city'] ?? null) === 1 && ($r['recipient_zone'] ?? null) === 298);
    }

    public function test_pathao_without_the_merchant_login_says_what_is_missing(): void
    {
        DB::table('couriers')->where('code', 'pathao')->update(['settings' => null]);
        Http::fake();
        $this->book(['courier_code' => 'pathao'])->assertStatus(500)
            ->assertJson(['error' => 'Pathao API credentials not configured: Merchant email, Merchant password']);
        Http::assertNothingSent();
    }

    public function test_redx_booking_needs_an_area(): void
    {
        Http::fake(['openapi.redx.com.bd/*' => Http::response(['tracking_id' => '21A427TU4BN3R'])]);
        $this->book(['courier_code' => 'redx'])->assertStatus(500);
        Http::assertNothingSent();
        $this->book(['courier_code' => 'redx', 'location' => ['area_id' => '12', 'area_name' => 'Mirpur DOHS']])
            ->assertOk()->assertJson(['consignment_id' => '21A427TU4BN3R']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/parcel') && $r->hasHeader('API-ACCESS-TOKEN', 'Bearer RX-TOKEN')
            && $r['delivery_area_id'] === 12 && $r['delivery_area'] === 'Mirpur DOHS' && $r['cash_collection_amount'] === '1060' && $r['parcel_weight'] === '500');
    }

    public function test_carrybee_paperfly_and_ecourier_booking(): void
    {
        foreach ([['carrybee', 'CB-ID', 'CB-SECRET', ['client_context' => 'CTX', 'store_id' => 'str_1']],
            ['paperfly', 'user', 'pass', ['paperfly_key' => 'PK', 'store_name' => 'Shop']],
            ['ecourier', 'EK', 'ES', ['user_id' => 'U1']]] as [$code, $key, $secret, $settings]) {
            DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => ucfirst($code), 'code' => $code, 'api_key' => $key,
                'api_secret' => $secret, 'settings' => json_encode($settings), 'is_active' => 1]);
        }
        Http::fake([
            'developers.carrybee.com/*' => Http::response(['data' => ['order' => ['consignment_id' => 'FX1']]], 201),
            'api.paperfly.com.bd/*' => Http::response(['success' => ['tracking_number' => 'Z-1', 'tracking_barcode' => '751'], 'response_code' => 200]),
            'backoffice.ecourier.com.bd/*' => Http::response(['response_code' => 200, 'ID' => 'ECR1']),
        ]);
        $h = $this->user('admin');
        $this->book(['courier_code' => 'carrybee'], $h)->assertOk()->assertJson(['consignment_id' => 'FX1']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/api/v2/orders') && $r->hasHeader('Client-Context', 'CTX')
            && $r['store_id'] === 'str_1' && $r['item_weight'] === 500 && $r['collectable_amount'] === 1060);
        $this->book(['courier_code' => 'paperfly'], $h)->assertOk()->assertJson(['consignment_id' => 'Z-1', 'tracking_code' => '751']);
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'new_order_v2') && $r->hasHeader('paperflykey', 'PK') && $r['packagePrice'] === '1060');
        $this->book(['courier_code' => 'ecourier', 'location' => ['city' => 'Dhaka', 'thana' => 'Badda', 'postcode' => '1212', 'area' => 'Badda', 'package_code' => '#2431']], $h)
            ->assertOk()->assertJson(['consignment_id' => 'ECR1']);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/order-place') && $r->hasHeader('USER-ID', 'U1')
            && $r['package_code'] === '#2431' && $r['product_price'] === 1060 && $r['payment_method'] === 'COD' && $r['product_id'] === '185');
    }

    public function test_settings_form_test_returns_stores(): void
    {
        Http::fake([
            'api-hermes.pathao.com/aladdin/api/v1/issue-token' => Http::response(['access_token' => 'PT']),
            'api-hermes.pathao.com/aladdin/api/v1/stores' => Http::response(['data' => ['data' => [['store_id' => 5, 'store_name' => 'Main', 'is_active' => 1]]]]),
        ]);
        $h = $this->user('admin');
        $this->postJson('/functions/v1/courier/test', ['courier_code' => 'pathao', 'api_key' => 'a', 'api_secret' => 'b', 'settings' => ['username' => 'u', 'password' => 'p']], $h)
            ->assertOk()->assertExactJson(['success' => true, 'stores' => [['id' => '5', 'name' => 'Main']]]);
        $this->postJson('/functions/v1/courier/test', ['courier_code' => 'carrybee', 'api_key' => 'a'], $h)
            ->assertOk()->assertJson(['success' => false, 'error' => 'Carrybee API credentials not configured: Client Secret, Client Context']);
    }

    public function test_tracking(): void
    {
        Http::fake(['portal.packzy.com/api/v1/status_by_trackingcode/SFR9' => Http::response(['status' => 200, 'delivery_status' => 'delivered'])]);
        $this->postJson('/functions/v1/courier/track', ['courier_code' => 'steadfast', 'consignment_id' => '1', 'tracking_code' => 'SFR9'], $this->user('admin'))
            ->assertOk()->assertExactJson(['success' => true, 'status' => 'delivered', 'details' => ['status' => 200, 'delivery_status' => 'delivered'], 'courier' => 'steadfast']);
    }

    public function test_access_and_errors(): void
    {
        $this->postJson('/functions/v1/courier/track', [])->assertStatus(401)->assertExactJson(['error' => 'Unauthorized']);
        $this->postJson('/functions/v1/courier/track', [], ['Authorization' => 'Bearer nope'])->assertStatus(401);
        $this->postJson('/functions/v1/courier/track', ['courier_code' => 'steadfast'], $this->user('staff'))
            ->assertStatus(403)->assertExactJson(['error' => 'Admin access required']); // staff cannot book or track
        $h = $this->user('super_admin');
        DB::table('couriers')->where('code', 'redx')->update(['is_active' => 0]);
        $this->book(['courier_code' => 'redx'], $h)->assertStatus(404)->assertJson(['error' => 'Courier redx not found or inactive']);
        $this->postJson('/functions/v1/courier/track', ['courier_code' => 'ecourier'], $h)->assertStatus(404)->assertJson(['error' => 'Courier ecourier not found']);
        $this->postJson('/functions/v1/courier/nothing', [], $h)->assertStatus(400)->assertExactJson(['error' => 'Invalid action']);
        $this->getJson('/functions/v1/courier/get-areas?courier=steadfast', $h)->assertOk()->assertJson(['success' => true, 'areas' => []]);
        $this->getJson('/functions/v1/courier/get-areas', $h)->assertStatus(400)->assertJson(['error' => 'Courier code required']);
        $this->call('OPTIONS', '/functions/v1/courier/track')->assertOk()->assertHeader('Access-Control-Allow-Headers');
    }

    public function test_phone_normalisation(): void
    {
        $this->assertSame('01712345678', CourierApi::normalizeBDPhone('+880 1712-345678'));
        $this->assertSame('01712345678', CourierApi::normalizeBDPhone('01712345678'));
        $this->assertSame('1712345678', CourierApi::normalizeBDPhone('1712345678'));
    }
}
