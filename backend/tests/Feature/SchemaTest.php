<?php

namespace Tests\Feature;

use App\Support\Import\SupabaseImportPlan;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class SchemaTest extends TestCase
{
    use RefreshDatabase;

    /** Laravel's own tables, not copied from Supabase. */
    private const INFRA = ['users', 'password_reset_tokens', 'sessions', 'auth_sessions', 'auth_refresh_tokens', 'sequences',
        'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'migrations', 'meta_event_queue', 'courier_payments', 'coupons', 'customer_wishlist_items', 'customer_addresses', 'return_requests', 'landing_pages', 'landing_page_revisions', 'landing_blocks', 'landing_page_views', 'landing_settings', 'landing_ai_runs', 'order_locks', 'order_notes', 'ad_spend_daily', 'ad_report_settings', 'contact_clicks', 'whatsapp_messages', 'finance_closings', 'ad_purchase_events', 'recovery_messages', 'mail_settings', 'mail_messages', 'offers', 'offer_uses', 'popups', 'popup_stats', 'user_totp', 'login_events', 'suppliers', 'purchase_orders', 'purchase_items', 'supplier_payments', 'redirects', 'coupon_uses'];

    public function test_every_supabase_table_exists_and_is_in_the_import_plan(): void
    {
        $tables = array_column(Schema::getTables(), 'name');
        $domain = array_values(array_diff($tables, self::INFRA));
        sort($domain);
        $plan = SupabaseImportPlan::tables();
        sort($plan);

        $this->assertCount(57, $plan);
        $this->assertSame($plan, $domain);
        $this->assertSame(count($plan), count(array_unique($plan)));
    }

    public function test_json_column_list_matches_the_schema(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('MariaDB reports JSON as LONGTEXT; the list exists for that reason.');
        }
        $declared = [];
        foreach (array_merge(['users'], SupabaseImportPlan::tables()) as $t) {
            foreach (Schema::getColumns($t) as $c) {
                if (strtolower($c['type_name']) === 'json') {
                    $declared[$t][] = $c['name'];
                }
            }
        }
        $expected = \App\Support\Rest\JsonColumns::MAP;
        ksort($declared);
        ksort($expected);
        $this->assertEquals($expected, $declared);
    }

    private function order(array $overrides = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Test', 'phone' => '01700000000']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge([
            'id' => $id, 'customer_id' => $customer, 'customer_name' => 'Test', 'customer_phone' => '01700000000',
            'customer_address' => 'Dhaka', 'status' => 'pending',
        ], $overrides));

        return $id;
    }

    public function test_only_one_active_incomplete_draft_per_phone(): void
    {
        $this->order(['status' => 'abandoned']);
        $this->order(['status' => 'confirmed']);                      // real orders are unaffected
        $this->order(['status' => 'abandoned', 'is_deleted' => true]); // trashed drafts are unaffected

        $this->expectException(QueryException::class);
        $this->order(['status' => 'abandoned']);
    }

    public function test_courier_event_accepted_once_but_stale_attempts_are_kept(): void
    {
        $order = $this->order(['status' => 'shipped']);
        $row = fn (string $result) => [
            'id' => (string) Str::uuid(), 'order_id' => $order, 'provider' => 'steadfast', 'source' => 'polling',
            'raw_status' => 'delivered', 'outcome' => 'final_delivered', 'target_status' => 'delivered',
            'event_key' => 'steadfast:delivered:shipped', 'result' => $result,
            'previous_status' => 'shipped', 'resulting_status' => 'delivered',
        ];
        DB::table('courier_status_events')->insert($row('stale'));
        DB::table('courier_status_events')->insert($row('stale'));
        DB::table('courier_status_events')->insert($row('applied'));

        $this->expectException(QueryException::class);
        DB::table('courier_status_events')->insert($row('ignored'));
    }

    public function test_courier_tracking_message_is_stored_once(): void
    {
        $order = $this->order(['status' => 'shipped']);
        $row = fn () => ['id' => (string) Str::uuid(), 'order_id' => $order, 'provider' => 'steadfast',
            'consignment_id' => '324424944', 'message' => 'Consignment has been listed for reversed back.', 'provider_time' => null];
        DB::table('courier_tracking_messages')->insert($row());

        $this->expectException(QueryException::class);
        DB::table('courier_tracking_messages')->insert($row());
    }

    public function test_utf8mb4_keeps_bangla_and_emoji(): void
    {
        $order = $this->order(['customer_address' => 'বাসা স্কুল রোড, গোয়ালা বাজার 🙂']);
        $this->assertSame('বাসা স্কুল রোড, গোয়ালা বাজার 🙂', DB::table('orders')->where('id', $order)->value('customer_address'));
    }

    public function test_times_are_utc(): void
    {
        $this->assertSame('+00:00', DB::selectOne('select @@session.time_zone as tz')->tz);
    }
}
