<?php

namespace Tests\Feature;

use App\Support\Meta\MetaEventLog;
use App\Support\Orders\OrderEffects;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Admin → Meta events: per-hour counts of what went to Meta, next to the orders; 30-day retention. */
class MetaEventLogTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): array
    {
        $id = (string) Str::uuid();
        $email = 'meta-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'super_admin']);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    public function test_hourly_counts_per_event_and_source_with_orders(): void
    {
        TableMeta::flush();
        $this->travelTo(\Illuminate\Support\Carbon::parse('2026-12-10 05:30:00', 'UTC')); // 11:30 Dhaka
        MetaEventLog::write([
            ['event_name' => 'PageView', 'event_id' => 'a', 'event_source_url' => 'https://chinastorebdb.com/product/rack?utm_source=fb',
                'user_data' => ['fbc' => 'fb.1.1765000000000.x', 'client_ip_address' => '2400:c600::1']],
            ['event_name' => 'ViewContent', 'event_id' => 'b', 'event_source_url' => 'https://chinastorebdb.com/product/rack'],
        ], 'browser', true, 200);
        MetaEventLog::write([['event_name' => 'ViewContent', 'event_id' => 'c']], 'browser', false, 400);
        $this->assertSame('/product/rack', DB::table('meta_event_log')->where('event_id', 'a')->value('event_url'));

        $r = $this->postJson('/rest/v1/rpc/admin_meta_event_stats', ['_day' => '2026-12-10'], $this->admin())->assertOk()->json();
        $vc = collect($r['events'])->firstWhere('event', 'ViewContent');
        $this->assertSame(['hour' => 11, 'event' => 'ViewContent', 'source' => 'browser', 'sent' => 1, 'not_sent' => 1,
            'product_page' => 1, 'with_fbc' => 0, 'with_ipv6' => 0, 'flagged' => 1], $vc);
        $pv = collect($r['events'])->firstWhere('event', 'PageView');
        $this->assertSame([1, 1, 1], [$pv['product_page'], $pv['with_fbc'], $pv['with_ipv6']]);
        $this->assertSame('2026-12-10', $r['day']);

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/admin_meta_event_stats', [])->assertStatus(400);

        $this->travelTo(now()->addDays(31));
        $this->assertSame(3, MetaEventLog::prune(30));
    }

    public function test_event_url_keeps_only_the_ads_own_tags(): void
    {
        $this->assertSame('https://chinastorebdb.com/product/rack?utm_campaign=test_dec&utm_content=v_a&fbclid=IwAR1',
            OrderEffects::sourceUrl('https://chinastorebdb.com/product/rack?utm_campaign=test_dec&phone=0171&utm_content=v_a&fbclid=IwAR1&name=x'));
        $this->assertSame('https://chinastorebdb.com/checkout', OrderEffects::sourceUrl('https://chinastorebdb.com/checkout?phone=1'));
    }
}
