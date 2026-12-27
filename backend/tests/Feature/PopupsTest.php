<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Offer popups: who may save them, what the storefront receives, and the view / click / close counters. */
class PopupsTest extends TestCase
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

        return ['apikey' => 'pk', 'Authorization' => 'Bearer '.$token];
    }

    private function save(array $h, array $over = [])
    {
        return $this->postJson('/rest/v1/rpc/admin_popup_save', array_merge([
            '_name' => 'Eid offer', '_image_desktop' => 'https://cdn.example.com/p.webp', '_image_mobile' => null, '_link_url' => '/shop',
            '_rules' => ['pages_mode' => 'all', 'paths' => [], 'audience' => 'new', 'exclude_buyers' => true, 'trigger' => 'delay', 'trigger_value' => 8, 'frequency_days' => 7],
        ], $over), $h);
    }

    private function active(): array
    {
        return $this->postJson('/rest/v1/rpc/public_popups', [], ['apikey' => 'pk'])->assertOk()->json();
    }

    public function test_only_managers_and_admins_save_and_input_is_checked(): void
    {
        $this->save($this->user('staff'))->assertStatus(400);
        $admin = $this->user('admin');
        $this->save($admin, ['_name' => 'x'])->assertStatus(400);
        $this->save($admin, ['_link_url' => 'javascript:alert(1)'])->assertStatus(400);
        $this->save($admin, ['_link_url' => '//evil.example.com'])->assertStatus(400);
        $this->save($admin, ['_image_desktop' => null])->assertStatus(400); // on, but nothing to show
        $this->save($admin, ['_rules' => ['pages_mode' => 'specific', 'paths' => []]])->assertStatus(400);
        $this->save($admin, ['_rules' => ['pages_mode' => 'specific', 'paths' => ['product/no-slash']]])->assertStatus(400);
        $this->save($admin, ['_starts_at' => '2026-12-30T00:00:00Z', '_ends_at' => '2026-12-29T00:00:00Z'])->assertStatus(400);
        $this->assertSame(0, DB::table('popups')->count());
        $this->save($admin)->assertOk();
        $this->save($this->user('manager'), ['_name' => 'Second'])->assertOk();
        $this->assertSame(2, DB::table('popups')->count());
    }

    public function test_the_trigger_values_are_kept_in_a_safe_range(): void
    {
        $admin = $this->user('admin');
        $this->save($admin, ['_rules' => ['trigger' => 'delay', 'trigger_value' => 0, 'frequency_days' => 5]])->assertOk();
        $r = $this->active()[0];
        // 0 seconds becomes 3 (never the instant the page opens); 5 days is not an option, so 7; no audience means everyone
        $this->assertSame([3, 7, 'all'], [$r['trigger_value'], $r['frequency_days'], $r['audience']]);
    }

    public function test_the_storefront_gets_only_active_popups_inside_their_dates(): void
    {
        $admin = $this->user('admin');
        $this->assertSame([], $this->active());
        $this->save($admin)->assertOk();
        $id = DB::table('popups')->value('id');
        $p = $this->active();
        $this->assertCount(1, $p);
        $this->assertSame([$id, 'https://cdn.example.com/p.webp', 'https://cdn.example.com/p.webp', '/shop'], [$p[0]['id'], $p[0]['image_desktop'], $p[0]['image_mobile'], $p[0]['link']]);
        $this->assertContains('/cart', $p[0]['blocked']);
        DB::table('popups')->where('id', $id)->update(['ends_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s')]);
        $this->assertSame([], $this->active());
        DB::table('popups')->where('id', $id)->update(['ends_at' => null, 'starts_at' => now('UTC')->addHour()->format('Y-m-d H:i:s')]);
        $this->assertSame([], $this->active());
        DB::table('popups')->where('id', $id)->update(['starts_at' => null, 'is_active' => 0]);
        $this->assertSame([], $this->active());
    }

    public function test_higher_priority_comes_first(): void
    {
        $admin = $this->user('admin');
        $this->save($admin, ['_name' => 'Low', '_priority' => 0])->assertOk();
        $this->save($admin, ['_name' => 'High', '_priority' => 5])->assertOk();
        $this->assertSame(['High', 'Low'], array_column($this->active(), 'name'));
    }

    public function test_events_are_counted_per_day_and_unknown_ones_are_ignored(): void
    {
        $admin = $this->user('admin');
        $this->save($admin)->assertOk();
        $id = DB::table('popups')->value('id');
        $ev = fn (string $event, ?string $popup = null) => $this->postJson('/rest/v1/rpc/public_popup_event', ['_popup_id' => $popup ?? $id, '_event' => $event], ['apikey' => 'pk'])->assertOk();
        foreach (['view', 'view', 'view', 'click', 'close', 'close', 'hack'] as $e) {
            $ev($e);
        }
        $ev('view', (string) Str::uuid());
        $ev('view', 'not-a-uuid');
        $row = DB::table('popup_stats')->first();
        $this->assertSame([3, 1, 2, 1], [(int) $row->views, (int) $row->clicks, (int) $row->closes, DB::table('popup_stats')->count()]);

        $list = $this->postJson('/rest/v1/rpc/admin_popups', ['_days' => 30], $admin)->assertOk()->json();
        $this->assertSame([3, 1, 2], [$list['popups'][0]['views'], $list['popups'][0]['clicks'], $list['popups'][0]['closes']]);
        $this->app['auth']->forgetGuards();
        $this->assertGreaterThanOrEqual(400, $this->postJson('/rest/v1/rpc/admin_popups', ['_days' => 30], ['apikey' => 'pk'])->status());
    }
}
