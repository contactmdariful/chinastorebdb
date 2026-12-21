<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** order-lock: one staff member works on an order at a time; stale locks free themselves; bosses may take over. */
class OrderLockTest extends TestCase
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
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        DB::table('team_profiles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'full_name' => ucfirst($role).' Person', 'display_name' => ucfirst($role).' Person', 'is_active' => 1]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['id' => $id, 'h' => ['Authorization' => 'Bearer '.$token]];
    }

    private function lock(array $body, array $h)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/order-lock', $body, $h);
    }

    public function test_second_staff_member_is_told_who_has_the_order(): void
    {
        $order = (string) Str::uuid();
        $a = $this->user('staff');
        $b = $this->user('staff');
        $this->lock(['action' => 'acquire', 'order_id' => $order], $a['h'])->assertOk()->assertJsonPath('ok', true);
        $this->lock(['action' => 'acquire', 'order_id' => $order], $a['h'])->assertOk()->assertJsonPath('ok', true); // heartbeat
        $this->lock(['action' => 'acquire', 'order_id' => $order], $b['h'])->assertOk()->assertJsonPath('ok', false)->assertJsonPath('holder.user_name', 'Staff Person');
        $this->assertSame(1, DB::table('order_locks')->count());
    }

    public function test_release_and_stale_locks_free_the_order(): void
    {
        $order = (string) Str::uuid();
        $a = $this->user('staff');
        $b = $this->user('staff');
        $this->lock(['action' => 'acquire', 'order_id' => $order], $a['h'])->assertJsonPath('ok', true);
        $this->lock(['action' => 'release', 'order_id' => $order], $b['h'])->assertOk(); // not the holder: nothing happens
        $this->lock(['action' => 'acquire', 'order_id' => $order], $b['h'])->assertJsonPath('ok', false);
        $this->lock(['action' => 'release', 'order_id' => $order], $a['h'])->assertOk();
        $this->lock(['action' => 'acquire', 'order_id' => $order], $b['h'])->assertJsonPath('ok', true);
        DB::table('order_locks')->where('order_id', $order)->update(['last_seen' => now('UTC')->subMinutes(5)->format('Y-m-d H:i:s')]);
        $this->lock(['action' => 'acquire', 'order_id' => $order], $a['h'])->assertJsonPath('ok', true); // b went away
    }

    public function test_only_a_manager_can_take_over_and_list_shows_live_locks(): void
    {
        $order = (string) Str::uuid();
        $staff = $this->user('staff');
        $boss = $this->user('manager');
        $this->lock(['action' => 'acquire', 'order_id' => $order], $staff['h'])->assertJsonPath('ok', true);
        $other = $this->user('staff');
        $this->lock(['action' => 'acquire', 'order_id' => $order, 'force' => true], $other['h'])->assertJsonPath('ok', false);
        $this->lock(['action' => 'acquire', 'order_id' => $order, 'force' => true], $boss['h'])->assertJsonPath('ok', true);
        $list = $this->lock(['action' => 'list'], $staff['h'])->assertOk()->json('locks');
        $this->assertCount(1, $list);
        $this->assertSame($boss['id'], $list[0]['user_id']);
        $this->assertFalse($list[0]['mine']);
    }

    public function test_needs_staff_sign_in_and_a_real_order_id(): void
    {
        $this->postJson('/functions/v1/order-lock', ['action' => 'list'])->assertStatus(401);
        $this->lock(['action' => 'acquire', 'order_id' => 'nope'], $this->user('staff')['h'])->assertStatus(400);
    }
}
