<?php

namespace Tests\Feature;

use App\Support\Courier\CourierHistory;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** check-courier-history: bdcourier, courier APIs, internal fallback, cache, staff-only access. */
class CourierHistoryTest extends TestCase
{
    use RefreshDatabase;

    private array $replies = [];

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        Http::fake(function ($request) {
            foreach ($this->replies as $fragment => $reply) {
                if (str_contains($request->url(), $fragment)) {
                    return $reply;
                }
            }

            return Http::response(['message' => 'not faked'], 404);
        });
    }

    private function bdcourier(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'fraud_check_config',
            'value' => json_encode(['bdcourier_api_key' => 'BD-KEY'])]);
    }

    private function staff(): array
    {
        $id = (string) Str::uuid();
        $email = 'staff-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'staff']);
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    public function test_bdcourier_rating_is_cached_for_a_day(): void
    {
        $this->bdcourier();
        $this->replies = ['api.bdcourier.com/courier-check' => Http::response(['status' => 'success', 'data' => [
            'pathao' => ['name' => 'Pathao', 'success_parcel' => 8, 'cancelled_parcel' => 2],
            'steadfast' => ['success_parcel' => '5', 'cancelled_parcel' => '0'],
            'redx' => ['success_parcel' => 0, 'cancelled_parcel' => 0],
            'summary' => ['total_parcel' => 15],
        ]])];
        $h = $this->staff();
        $r = $this->postJson('/functions/v1/check-courier-history', ['phone' => '01712-345678'], $h)->assertOk();
        $this->assertSame(['success' => true, 'rating' => 87, 'totalDeliveries' => 15, 'successfulDeliveries' => 13, 'failedDeliveries' => 2,
            'returnedDeliveries' => 0, 'source' => 'courier',
            'courierData' => ['pathao' => ['success' => 8, 'cancel' => 2, 'total' => 10], 'steadfast' => ['success' => 5, 'cancel' => 0, 'total' => 5]]], $r->json());
        Http::assertSent(fn ($req) => $req->hasHeader('Authorization', 'Bearer BD-KEY') && $req['phone'] === '01712345678');
        $cache = DB::table('fraud_check_cache')->where('phone', '8801712345678')->first();
        $this->assertSame(['courier', 0], [$cache->source, (int) $cache->is_fallback]);
        $this->assertGreaterThan(now('UTC')->addHours(23)->format('Y-m-d H:i:s'), $cache->expires_at);

        $again = $this->postJson('/functions/v1/check-courier-history', ['phone' => '8801712345678'], $h)->assertOk();
        $this->assertSame([87, true], [$again->json('rating'), $again->json('cached')]);
        $this->assertCount(1, Http::recorded());

        // An internal risk score lowers the shown rating.
        DB::table('customers')->insert(['id' => (string) Str::uuid(), 'name' => 'R', 'phone' => '8801712345678', 'risk_score' => 30]);
        $risk = $this->postJson('/functions/v1/check-courier-history', ['phone' => '01712345678'], $h)->json();
        $this->assertSame([57, 'Customer has poor delivery history. Recommend advance payment.'], [$risk['rating'], $risk['message']]);
    }

    public function test_provider_failure_never_caches_a_fake_zero(): void
    {
        $this->bdcourier();
        $this->replies = ['api.bdcourier.com' => Http::response('down', 500)];
        $r = $this->postJson('/functions/v1/check-courier-history', ['phone' => '01712345678'], $this->staff())->assertOk();
        $this->assertSame(['success' => false, 'message' => 'Courier history service is not responding. Try again.'], $r->json());
        $this->assertSame(0, DB::table('fraud_check_cache')->count());
    }

    public function test_courier_apis_then_internal_orders(): void
    {
        DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => 'Pathao', 'code' => 'pathao', 'api_key' => 'P', 'api_secret' => 'S', 'is_active' => 1,
            'settings' => json_encode(['username' => 'm@example.com', 'password' => 'pw'])]);
        DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => 'RedX', 'code' => 'redx', 'api_key' => 'R', 'is_active' => 1]);
        $this->replies = [
            'issue-token' => Http::response(['access_token' => 'T']),
            'aladdin/api/v1/orders?phone=01812345678' => Http::response(['data' => ['data' => [['order_status' => 'Delivered'], ['order_status' => 'Returned'], ['order_status' => 'Pending']]]]),
            'fraud-check?phone=01812345678' => Http::response(['delivery' => 3, 'cancel' => 0]),
        ];
        [$status, $r] = CourierHistory::handle(['phone' => '01812345678']);
        $this->assertSame([200, 80, 'courier', 5], [$status, $r['rating'], $r['source'], $r['totalDeliveries']]);
        $this->assertSame(['pathao' => ['success' => 1, 'cancel' => 1, 'total' => 2], 'redx' => ['success' => 3, 'cancel' => 0, 'total' => 3]], $r['courierData']);
        $this->assertArrayNotHasKey('message', $r); // exactly 80: neither "poor" (< 60) nor "moderate" (< 80)

        // Nothing from couriers: our own delivered / returned / cancelled orders.
        $this->replies = [];
        $c = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $c, 'name' => 'K', 'phone' => '8801912345678']);
        foreach (['delivered', 'returned', 'pending'] as $i => $st) {
            DB::table('orders')->insert(['id' => (string) Str::uuid(), 'order_number' => (string) (200 + $i), 'customer_id' => $c, 'customer_name' => 'K',
                'customer_phone' => '8801912345678', 'customer_address' => 'x', 'shipping_zone' => 'inside_dhaka', 'status' => $st, 'subtotal' => 1, 'total' => 1]);
        }
        [, $r] = CourierHistory::handle(['phone' => '01912345678']);
        $this->assertSame([50, 'internal', 2, $c], [$r['rating'], $r['source'], $r['totalDeliveries'], $r['customerId']]);

        // A new customer: 0, cached only 15 minutes.
        [, $r] = CourierHistory::handle(['phone' => '01512345678']);
        $this->assertSame([0, 'new_customer'], [$r['rating'], $r['source']]);
        $this->assertLessThan(now('UTC')->addMinutes(16)->format('Y-m-d H:i:s'), DB::table('fraud_check_cache')->where('phone', '8801512345678')->value('expires_at'));
    }

    public function test_legacy_new_customer_cache_is_corrected(): void
    {
        DB::table('fraud_check_cache')->insert(['id' => (string) Str::uuid(), 'phone' => '8801712345678', 'rating' => 75, 'total_deliveries' => 0,
            'source' => 'new_customer', 'is_fallback' => 0, 'expires_at' => now('UTC')->addHour()->format('Y-m-d H:i:s.u')]);
        [, $r] = CourierHistory::handle(['phone' => '01712345678']);
        $this->assertSame([50, true, 'Delivery history could not be verified. Using fallback rating.'], [$r['rating'], $r['cached'], $r['message']]);
        $this->assertSame([1, '50.00'], [(int) DB::table('fraud_check_cache')->value('is_fallback'), DB::table('fraud_check_cache')->value('rating')]);
    }

    public function test_staff_only_except_warmup(): void
    {
        $this->postJson('/functions/v1/check-courier-history', ['action' => 'warmup'])->assertOk()->assertExactJson(['ok' => true]);
        $this->postJson('/functions/v1/check-courier-history', ['phone' => '01712345678'])->assertStatus(401);
        $this->postJson('/functions/v1/check-courier-history', ['phone' => '01712345678'], ['Authorization' => 'Bearer public-anon-key'])->assertStatus(401);
        $this->postJson('/functions/v1/check-courier-history', [], $this->staff())->assertStatus(400)->assertJson(['message' => 'Phone number required']);
        $this->assertSame(0, DB::table('fraud_check_cache')->count());
    }

    public function test_new_order_warms_the_rating(): void
    {
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        $this->postJson('/functions/v1/place-order', ['request_id' => (string) Str::uuid(), 'name' => 'Rahim', 'phone' => '01612345678',
            'address' => 'Mirpur 10, Dhaka', 'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $p, 'quantity' => 1]],
            'requires_advance_payment' => false, 'advance_payment_amount' => 0, 'risk_score' => 0, 'is_flagged' => false])->assertOk();
        $this->assertSame('new_customer', DB::table('fraud_check_cache')->where('phone', '8801612345678')->value('source'));
    }

    public function test_upsert_blocks_and_creates_customers(): void
    {
        // A blocked device no longer blocks (only a phone does)
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'device', 'value' => 'bad-device']);
        $this->assertSame(200, CourierHistory::handle(['phone' => '01712345678', 'action' => 'upsert', 'device_id' => 'bad-device'])[0]);
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801712345678']);
        $this->assertSame(403, CourierHistory::handle(['phone' => '01712345678', 'action' => 'upsert', 'device_id' => 'ok'])[0]);
        DB::table('blocked_entries')->where('type', 'phone')->delete();
        [$s, $r] = CourierHistory::handle(['phone' => '01712345678', 'action' => 'upsert', 'name' => 'Karim', 'device_id' => 'ok']);
        $this->assertSame([200, 'Karim'], [$s, DB::table('customers')->where('id', $r['customerId'])->value('name')]);
    }
}
