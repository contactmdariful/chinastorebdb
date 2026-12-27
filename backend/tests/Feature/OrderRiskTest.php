<?php

namespace Tests\Feature;

use App\Support\Orders\OrderRisk;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Staff risk advice on orders: the rules, the settings and who may call it. */
class OrderRiskTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['Authorization' => 'Bearer '.$token];
    }

    private function order(string $phone, string $status = 'pending', float $total = 960, array $extra = []): string
    {
        $cust = DB::table('customers')->where('phone', $phone)->value('id');
        if (! $cust) {
            $cust = (string) Str::uuid();
            DB::table('customers')->insert(['id' => $cust, 'name' => 'Rafi', 'phone' => $phone]);
        }
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'customer_id' => $cust, 'order_number' => (string) random_int(1000, 99999), 'status' => $status,
            'customer_name' => 'Rafi Ahmed', 'customer_phone' => $phone, 'customer_address' => 'House 12, Road 5, Dhanmondi, Dhaka',
            'subtotal' => $total, 'shipping_cost' => 0, 'total' => $total, 'created_at' => now('UTC')->subDays(5)->format('Y-m-d H:i:s.u')], $extra));

        return $id;
    }

    public function test_new_customer_with_a_normal_order_is_green_without_reasons(): void
    {
        $id = $this->order('8801711111111');
        $r = OrderRisk::forOrders([$id])[$id];
        $this->assertSame('green', $r['level']);
        $this->assertSame('', $r['advice']);
    }

    public function test_earlier_failed_orders_turn_it_red_and_the_order_itself_is_not_counted(): void
    {
        $this->order('8801722222222', 'cancelled');
        $this->order('8801722222222', 'returned');
        $new = $this->order('8801722222222');
        $r = OrderRisk::forOrders([$new])[$new];
        $this->assertSame('red', $r['level']);
        $this->assertStringContainsString('advance', $r['advice']);

        // The same two failed orders, looked at from the cancelled one: only one earlier failure, so not red for that reason.
        $one = $this->order('8801733333333', 'cancelled');
        $this->assertSame('green', OrderRisk::forOrders([$one])[$one]['level']);
    }

    public function test_one_earlier_failure_is_yellow_and_a_delivered_history_is_green(): void
    {
        $this->order('8801744444444', 'cancelled');
        $a = $this->order('8801744444444');
        $this->assertSame('yellow', OrderRisk::forOrders([$a])[$a]['level']);

        $this->order('8801755555555', 'delivered');
        $b = $this->order('8801755555555');
        $r = OrderRisk::forOrders([$b])[$b];
        $this->assertSame('green', $r['level']);
        $this->assertContains('Delivered before (1)', $r['reasons']);
    }

    public function test_poor_courier_record_blocked_numbers_and_repeat_orders(): void
    {
        $poor = $this->order('8801766666666');
        DB::table('fraud_check_cache')->insert(['id' => (string) Str::uuid(), 'phone' => '8801766666666', 'rating' => 30, 'expires_at' => now('UTC')->addDay()->format('Y-m-d H:i:s.u')]);
        $this->assertSame('red', OrderRisk::forOrders([$poor])[$poor]['level']);

        $avg = $this->order('8801777777777');
        DB::table('fraud_check_cache')->insert(['id' => (string) Str::uuid(), 'phone' => '8801777777777', 'rating' => 60, 'expires_at' => now('UTC')->addDay()->format('Y-m-d H:i:s.u')]);
        $this->assertSame('yellow', OrderRisk::forOrders([$avg])[$avg]['level']);

        $expired = $this->order('8801788888888');
        DB::table('fraud_check_cache')->insert(['id' => (string) Str::uuid(), 'phone' => '8801788888888', 'rating' => 10, 'expires_at' => now('UTC')->subDay()->format('Y-m-d H:i:s.u')]);
        $this->assertSame('green', OrderRisk::forOrders([$expired])[$expired]['level']);

        $blocked = $this->order('8801799999999');
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801799999999']);
        $this->assertSame('red', OrderRisk::forOrders([$blocked])[$blocked]['level']);

        $now = now('UTC')->format('Y-m-d H:i:s.u');
        $x = $this->order('8801700000001', 'pending', 960, ['created_at' => $now]);
        $y = $this->order('8801700000001', 'pending', 960, ['created_at' => $now]);
        $this->assertSame('yellow', OrderRisk::forOrders([$y])[$y]['level']);
        $this->assertSame('yellow', OrderRisk::forOrders([$x])[$x]['level']);
    }

    public function test_big_first_order_and_short_address_are_yellow_and_the_switch_turns_everything_off(): void
    {
        $big = $this->order('8801700000002', 'pending', 9000);
        $this->assertSame('yellow', OrderRisk::forOrders([$big])[$big]['level']);
        $short = $this->order('8801700000003', 'pending', 960, ['customer_address' => 'Dhaka']);
        $this->assertContains('Very short address', OrderRisk::forOrders([$short])[$short]['reasons']);

        OrderRisk::saveConfig(['enabled' => false]);
        $this->assertSame([], OrderRisk::forOrders([$big]));
    }

    public function test_rpc_is_staff_only_and_only_managers_save_the_rules(): void
    {
        $id = $this->order('8801700000004');
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/staff_order_risk', ['_order_ids' => [$id]])->assertStatus(400);

        $agent = $this->user('staff');
        $this->postJson('/rest/v1/rpc/staff_order_risk', ['_order_ids' => [$id, 'not-an-id']], $agent)->assertOk()->assertJsonPath($id.'.level', 'green');
        $this->postJson('/rest/v1/rpc/admin_risk_rules', [], $agent)->assertOk()->assertJsonPath('failed_red', 2);
        $this->postJson('/rest/v1/rpc/admin_risk_rules_save', ['_rules' => ['failed_red' => 3]], $agent)->assertStatus(400);

        $boss = $this->user('manager');
        $this->postJson('/rest/v1/rpc/admin_risk_rules_save', ['_rules' => ['failed_red' => 3, 'courier_red_below' => 80, 'courier_yellow_below' => 20]], $boss)->assertStatus(400);
        $this->postJson('/rest/v1/rpc/admin_risk_rules_save', ['_rules' => ['failed_red' => 3, 'big_first_order' => 0]], $boss)->assertOk()
            ->assertJsonPath('failed_red', 3)->assertJsonPath('big_first_order', 0);
        $this->assertSame(3, OrderRisk::config()['failed_red']);
    }
}
