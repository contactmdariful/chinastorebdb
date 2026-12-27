<?php

namespace Tests\Feature;

use App\Support\Recovery\Recovery;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Incomplete-order recovery: the settings, the sweep (who gets what, who never does) and the admin report. */
class RecoveryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        // Noon in Dhaka: outside the quiet hours.
        Carbon::setTestNow(Carbon::parse('2026-12-28 06:00:00', 'UTC'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['id' => $id, 'h' => ['Authorization' => 'Bearer '.$token]];
    }

    private function abandoned(string $phone = '8801712345678', int $minutesAgo = 15, array $extra = []): string
    {
        $cust = DB::table('customers')->where('phone', $phone)->value('id');
        if (! $cust) {
            $cust = (string) Str::uuid();
            DB::table('customers')->insert(['id' => $cust, 'name' => 'Rafi', 'phone' => $phone]);
        }
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'customer_id' => $cust, 'order_number' => null, 'status' => 'abandoned', 'customer_name' => 'Rafi Ahmed',
            'customer_phone' => $phone, 'customer_address' => 'Dhaka', 'subtotal' => 900, 'shipping_cost' => 60, 'total' => 960,
            'notes' => json_encode(['cart_data' => [['productId' => (string) Str::uuid(), 'productName' => 'Stool', 'price' => 900, 'quantity' => 1]], 'source' => 'abandoned_checkout']),
            'created_at' => now('UTC')->subMinutes($minutesAgo)->format('Y-m-d H:i:s.u')] + $extra);

        return $id;
    }

    private function enable(array $steps = ['wa1' => ['on' => true]]): void
    {
        Recovery::saveConfig(['enabled' => true, 'steps' => $steps]);
        DB::table('site_settings')->updateOrInsert(['key' => 'whatsapp_config'], ['id' => (string) Str::uuid(), 'value' => json_encode(['enabled' => true]), 'updated_at' => now()]);
    }

    public function test_quiet_hours_wrap_midnight(): void
    {
        $this->assertTrue(Recovery::quiet(23, 22, 9));
        $this->assertTrue(Recovery::quiet(3, 22, 9));
        $this->assertFalse(Recovery::quiet(12, 22, 9));
        $this->assertFalse(Recovery::quiet(9, 22, 9));
        $this->assertTrue(Recovery::quiet(14, 13, 15));
        $this->assertFalse(Recovery::quiet(5, 5, 5));
    }

    public function test_nothing_is_sent_until_it_is_switched_on(): void
    {
        $this->abandoned();
        $this->assertSame(0, Recovery::sweep());
        $this->assertSame(0, DB::table('whatsapp_messages')->count());
        $this->assertFalse(Recovery::config()['enabled']);
    }

    public function test_a_due_incomplete_order_gets_one_whatsapp_reminder_only_once(): void
    {
        $this->enable();
        $id = $this->abandoned('8801712345678', 15);
        $fresh = $this->abandoned('8801812345678', 3); // not yet due
        $this->assertSame(1, Recovery::sweep());
        $this->assertSame(0, Recovery::sweep()); // already done
        $m = DB::table('whatsapp_messages')->where('order_id', $id)->first();
        $this->assertNotNull($m);
        $this->assertSame('recovery', $m->kind);
        $this->assertStringContainsString('Rafi', $m->body);
        $this->assertStringContainsString('http', $m->body); // the link to the shop
        $this->assertNull(DB::table('whatsapp_messages')->where('order_id', $fresh)->first());
        $this->assertSame('queued', DB::table('recovery_messages')->where('order_id', $id)->value('status'));
        $this->assertTrue(DB::table('order_events')->where('order_id', $id)->where('event_type', 'recovery_sent')->exists());
    }

    public function test_it_never_messages_in_the_quiet_hours(): void
    {
        $this->enable();
        $this->abandoned();
        Carbon::setTestNow(Carbon::parse('2026-12-28 18:30:00', 'UTC')); // 00:30 in Dhaka
        $this->assertSame(0, Recovery::sweep());
        $this->assertSame(0, DB::table('recovery_messages')->count());
    }

    public function test_orders_staff_have_touched_or_the_customer_already_completed_are_left_alone(): void
    {
        $this->enable();
        $called = $this->abandoned('8801711111111', 15, ['call_status' => 'no_answer']);
        $noted = $this->abandoned('8801722222222', 15, ['first_contact_at' => now('UTC')->format('Y-m-d H:i:s')]);
        $done = $this->abandoned('8801733333333', 30);
        $cust = DB::table('customers')->where('phone', '8801733333333')->value('id');
        DB::table('orders')->insert(['id' => (string) Str::uuid(), 'customer_id' => $cust, 'order_number' => '9001', 'status' => 'pending', 'customer_name' => 'Rafi',
            'customer_phone' => '8801733333333', 'customer_address' => 'Dhaka', 'subtotal' => 900, 'shipping_cost' => 60, 'total' => 960,
            'created_at' => now('UTC')->subMinutes(5)->format('Y-m-d H:i:s.u')]);
        $this->assertSame(0, Recovery::sweep());
        $this->assertSame(0, DB::table('whatsapp_messages')->count());
        $this->assertSame('ordered', DB::table('recovery_messages')->where('order_id', $done)->value('detail'));
        $this->assertNull(DB::table('recovery_messages')->where('order_id', $called)->first());
        $this->assertNull(DB::table('recovery_messages')->where('order_id', $noted)->first());
    }

    public function test_blocked_risky_and_recently_messaged_numbers_are_skipped(): void
    {
        $this->enable();
        $blocked = $this->abandoned('8801744444444');
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801744444444']);
        $risky = $this->abandoned('8801755555555', 15, ['risk_score' => 95]);
        $a = $this->abandoned('8801766666666', 15);
        $this->assertSame(1, Recovery::sweep());
        $this->assertSame('blocked', DB::table('recovery_messages')->where('order_id', $blocked)->value('detail'));
        $this->assertSame('risky', DB::table('recovery_messages')->where('order_id', $risky)->value('detail'));
        // The same number leaves another cart later: the cooldown holds the reminder back.
        DB::table('orders')->where('id', $a)->update(['is_deleted' => 1]);
        $b = $this->abandoned('8801766666666', 15);
        Recovery::sweep();
        $this->assertSame('queued', DB::table('recovery_messages')->where('order_id', $a)->value('status'));
        $this->assertSame('cooldown', DB::table('recovery_messages')->where('order_id', $b)->value('detail'));
    }

    public function test_a_skipped_order_skips_all_its_steps_and_nothing_is_sent_when_whatsapp_is_off(): void
    {
        Recovery::saveConfig(['enabled' => true, 'steps' => ['wa1' => ['on' => true], 'wa2' => ['on' => true]]]);
        $id = $this->abandoned();
        $this->assertSame(0, Recovery::sweep()); // WhatsApp not switched on: no claim, nothing sent
        $this->assertSame(0, DB::table('recovery_messages')->count());
        DB::table('site_settings')->updateOrInsert(['key' => 'whatsapp_config'], ['id' => (string) Str::uuid(), 'value' => json_encode(['enabled' => true]), 'updated_at' => now()]);
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801712345678']);
        Recovery::sweep();
        $this->assertSame(2, DB::table('recovery_messages')->where('order_id', $id)->where('status', 'skipped')->count());
    }

    public function test_settings_are_clamped_and_only_managers_save_them(): void
    {
        $staff = $this->user('staff');
        $boss = $this->user('manager');
        $post = function (array $body, array $h) {
            $this->app['auth']->forgetGuards();

            return $this->postJson('/functions/v1/recovery', $body, $h);
        };
        $post(['action' => 'get'], $staff['h'])->assertOk()->assertJsonPath('config.enabled', false);
        $post(['action' => 'save', 'config' => ['enabled' => true]], $staff['h'])->assertStatus(403);
        $r = $post(['action' => 'save', 'config' => ['enabled' => true, 'max_age_hours' => 500, 'steps' => ['wa1' => ['delay_minutes' => 1, 'body' => 'Hi {{name}}']]]], $boss['h'])->assertOk();
        $r->assertJsonPath('config.enabled', true)->assertJsonPath('config.max_age_hours', 72)->assertJsonPath('config.steps.wa1.delay_minutes', 10)->assertJsonPath('config.steps.wa1.body', 'Hi {{name}}');
        $post(['action' => 'save', 'config' => ['steps' => ['wa1' => ['body' => str_repeat('x', 1001)]]]], $boss['h'])->assertStatus(422);
        $this->postJson('/functions/v1/recovery', ['action' => 'get'])->assertStatus(401);
    }

    public function test_the_report_counts_incomplete_checkouts_stages_and_who_came_back_after_a_message(): void
    {
        $staff = $this->user('staff');
        $mk = fn (string $phone, string $name, string $addr, int $recovered) => DB::table('abandoned_checkouts')->insert(['id' => (string) Str::uuid(), 'customer_name' => $name,
            'customer_phone' => $phone, 'customer_address' => $addr, 'shipping_zone' => 'inside_dhaka', 'cart_items' => '[]', 'subtotal' => 900, 'total' => 960,
            'recovered' => $recovered, 'status' => $recovered ? 'converted' : 'pending', 'expires_at' => now('UTC')->addDay()->format('Y-m-d H:i:s'),
            'created_at' => now('UTC')->subHours(3)->format('Y-m-d H:i:s.u'), 'updated_at' => now('UTC')->subHour()->format('Y-m-d H:i:s.u')]);
        $mk('8801711111111', '', '', 0);
        $mk('8801722222222', 'Karim', '', 0);
        $mk('8801733333333', 'Rafi', 'Dhaka', 1);
        $mk('8801744444444', 'Sumi', 'Dhaka', 1);
        $order = $this->abandoned('8801733333333');
        DB::table('recovery_messages')->insert(['id' => (string) Str::uuid(), 'order_id' => $order, 'step_key' => 'wa1', 'channel' => 'whatsapp', 'phone' => '8801733333333',
            'status' => 'sent', 'created_at' => now('UTC')->subHours(2)->format('Y-m-d H:i:s.u')]);
        $this->app['auth']->forgetGuards();
        $r = $this->postJson('/functions/v1/recovery', ['action' => 'report'], $staff['h'])->assertOk();
        $r->assertJsonPath('incomplete.count', 4)->assertJsonPath('incomplete.recovered', 2)
            ->assertJsonPath('stages.phone_only', 1)->assertJsonPath('stages.name_only', 1)->assertJsonPath('stages.address_filled', 2)
            ->assertJsonPath('steps.wa1.sent', 1)->assertJsonPath('came_back.whatsapp.orders', 1);
        $this->assertEquals(960, $r->json('came_back.whatsapp.value'));
    }
}
