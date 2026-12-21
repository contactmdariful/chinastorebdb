<?php

namespace Tests\Feature;

use App\Support\Db\Rows;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** send-sms, order-status-notification, the new-order SMS from place-order and the delayed incomplete alert. */
class SmsTest extends TestCase
{
    use RefreshDatabase;

    private string $product;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        $this->setting('sms_config', ['api_key' => 'KEY', 'sender_id' => 'SID', 'is_enabled' => true, 'language' => 'bn',
            'notify_on' => ['pending', 'confirmed', 'shipped']]);
        $this->setting('admin_notification_config', ['is_enabled' => true, 'phones' => ['01811111111', '8801811111111', ' ', '01922222222']]);
        Http::fake(['bulksmsbd.net/*' => function () {
            if ($this->failConnects > 0) {
                $this->failConnects--;
                throw new \Illuminate\Http\Client\ConnectionException('cURL error 28: Connection timed out after 8001 milliseconds');
            }

            return Http::response($this->smsReply);
        }]);
    }

    /** What the fake BulkSMSBD answers (a second Http::fake() would not replace the first stub). */
    private array $smsReply = ['response_code' => 202, 'success_message' => 'ok'];

    private int $failConnects = 0;

    private function setting(string $key, array $value): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => $key, 'value' => json_encode($value)]], ['key'], ['value']);
    }

    private function staff(string $role = 'staff'): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(array $o = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => $o['customer_phone'] ?? '8801712345678']);
        $row = Rows::insert('orders', array_merge(['customer_id' => $customer, 'customer_name' => 'Rahim', 'customer_phone' => '8801712345678',
            'customer_address' => 'Mirpur 10, Dhaka', 'shipping_zone' => 'inside_dhaka', 'subtotal' => 500, 'shipping_cost' => 60, 'total' => 560], $o));

        return $row['id'];
    }

    private function sentTo(): array
    {
        return Http::recorded()->map(fn ($pair) => $pair[0]['number'])->all();
    }

    public function test_new_order_sends_customer_sms_and_one_admin_alert_per_phone(): void
    {
        $r = $this->postJson('/functions/v1/place-order', [
            'request_id' => (string) Str::uuid(), 'name' => 'Rahim', 'phone' => '01712345678', 'address' => 'Mirpur 10, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $this->product, 'quantity' => 1]],
            'requires_advance_payment' => false, 'advance_payment_amount' => 0, 'risk_score' => 0, 'is_flagged' => false,
        ])->assertOk();
        $id = $r->json('orderId');
        $n = $r->json('orderNumber');

        $this->assertEqualsCanonicalizing(['8801712345678', '8801811111111', '8801922222222'], $this->sentTo());
        $customer = DB::table('sms_logs')->where('order_id', $id)->where('type', 'order_pending')->first();
        $this->assertSame("Rahim, অর্ডার #$n পেয়েছি। শীঘ্রই কনফার্ম করা হবে। chinastorebdb.com", $customer->message);
        $this->assertSame('sent', $customer->status);
        $this->assertNotNull($customer->sent_at);
        $admin = DB::table('sms_logs')->where('order_id', $id)->where('type', 'admin_alert')->get();
        $this->assertCount(2, $admin);
        $this->assertSame("New order! #$n - Rahim - BDT 580 - Mirpur 10, Dhaka chinastorebdb.com", $admin[0]->message);
        Http::assertSent(fn (HttpRequest $req) => $req['api_key'] === 'KEY' && $req['senderid'] === 'SID');
    }

    public function test_failed_new_order_sms_is_tried_again_by_the_scheduler_without_holding_the_order(): void
    {
        $this->smsReply = ['response_code' => 1007, 'error_message' => 'Balance Insufficient'];
        $r = $this->postJson('/functions/v1/place-order', [
            'request_id' => (string) Str::uuid(), 'name' => 'Rahim', 'phone' => '01712345678', 'address' => 'Mirpur 10, Dhaka',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $this->product, 'quantity' => 1]],
            'requires_advance_payment' => false, 'advance_payment_amount' => 0, 'risk_score' => 0, 'is_flagged' => false,
        ])->assertOk(); // the order is saved even though SMS failed
        $id = $r->json('orderId');
        $job = DB::table('order_sms_jobs')->where('order_id', $id)->first();
        $this->assertSame(['pending', 'pending', 1], [$job->order_status, $job->state, (int) $job->attempts]);

        $this->smsReply = ['response_code' => 202, 'success_message' => 'ok'];
        $this->travel(3)->minutes();
        $this->artisan('zabely:process-order-sms')->assertSuccessful();
        $this->assertSame('done', DB::table('order_sms_jobs')->where('order_id', $id)->value('state'));
        $this->assertSame(1, DB::table('sms_logs')->where('order_id', $id)->where('type', 'order_pending')->where('status', 'sent')->count());
        $this->assertSame(2, DB::table('sms_logs')->where('order_id', $id)->where('type', 'admin_alert')->where('status', 'sent')->count());
    }

    public function test_admin_alert_still_goes_when_customer_status_sms_is_off(): void
    {
        $this->setting('sms_config', ['api_key' => 'KEY', 'sender_id' => 'SID', 'is_enabled' => true, 'notify_on' => ['shipped']]);
        $id = $this->order();
        [$status, $body] = \App\Support\Sms\OrderNotifier::handle(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true);
        $this->assertSame(200, $status);
        $this->assertSame(['success' => true, 'skipped' => true, 'message' => 'Customer SMS disabled for this status'], $body);
        $this->assertSame(2, DB::table('sms_logs')->where('type', 'admin_alert')->count());
        $this->assertSame(0, DB::table('sms_logs')->where('type', 'order_pending')->count());
    }

    public function test_status_sms_over_http_staff_only_once_with_courier_link(): void
    {
        $courier = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $courier, 'name' => 'Steadfast', 'code' => 'steadfast']);
        $id = $this->order(['status' => 'shipped', 'courier_id' => $courier, 'tracking_code' => 'SF123']);

        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'shipped'])
            ->assertStatus(401)->assertJson(['error' => 'Missing Authorization header']);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'shipped'], ['Authorization' => 'Bearer public-anon-key'])
            ->assertStatus(401)->assertJson(['error' => 'Invalid token']);

        $h = $this->staff();
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'confirmed'], $h)
            ->assertOk()->assertJson(['skipped' => true, 'message' => 'Order status changed; stale notification skipped']);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'shipped'], $h)
            ->assertOk()->assertJson(['success' => true, 'message' => 'Notification sent']);
        $n = DB::table('orders')->where('id', $id)->value('order_number');
        // The link variant needs a 2nd segment, so (exactly like smsText.ts) the tracking-code variant is sent.
        $this->assertSame("অর্ডার #$n পাঠানো হয়েছে। ট্র্যাকিং: SF123 chinastorebdb.com",
            DB::table('sms_logs')->where('type', 'order_shipped')->value('message'));
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'shipped'], $h)
            ->assertOk()->assertJson(['success' => true, 'skipped' => true]);
        $this->assertCount(1, Http::recorded()); // the admin alert is only for the server's new-order call

        $this->postJson('/functions/v1/order-status-notification', ['order_id' => 'x', 'new_status' => 'shipped'], $h)->assertStatus(400);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => (string) Str::uuid(), 'new_status' => 'shipped'], $h)->assertStatus(404);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'processing'], $h)
            ->assertOk()->assertJson(['message' => 'No notification configured for this status']);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'abandoned'], $h)
            ->assertOk()->assertJson(['message' => 'Order status changed; stale notification skipped']);
    }

    public function test_provider_failure_is_logged_and_reported(): void
    {
        $this->smsReply = ['response_code' => 1007, 'error_message' => 'Balance Insufficient'];
        $id = $this->order(['status' => 'confirmed']);
        $this->postJson('/functions/v1/order-status-notification', ['order_id' => $id, 'new_status' => 'confirmed'], $this->staff())
            ->assertStatus(502)->assertJson(['success' => false, 'message' => 'Failed to send notification', 'error' => 'Balance Insufficient']);
        $log = DB::table('sms_logs')->first();
        $this->assertSame(['failed', 'Balance Insufficient', null], [$log->status, $log->error_message, $log->sent_at]);
        $this->assertSame(1007, json_decode($log->provider_response, true)['response_code']);
    }

    public function test_incomplete_order_alert_is_queued_and_sent_after_five_minutes(): void
    {
        $id = $this->order(['status' => 'abandoned', 'created_at' => now('UTC')->subMinutes(3)->format('Y-m-d H:i:s.u')]);
        $job = DB::table('order_sms_jobs')->where('order_id', $id)->first();
        $this->assertSame('pending', $job->state);

        $this->artisan('zabely:process-order-sms')->assertSuccessful();
        $this->assertCount(0, Http::recorded()); // not due yet

        DB::table('orders')->where('id', $id)->update(['created_at' => now('UTC')->subMinutes(6)->format('Y-m-d H:i:s.u')]);
        DB::table('order_sms_jobs')->where('id', $job->id)->update(['due_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s.u')]);
        $this->artisan('zabely:process-order-sms')->assertSuccessful();
        $n = DB::table('orders')->where('id', $id)->value('order_number');
        $this->assertSame(2, DB::table('sms_logs')->where('type', 'admin_incomplete_alert')->count());
        $this->assertSame("Incomplete 5 min! #$n - Rahim - BDT 560 - Mirpur 10, Dhaka chinastorebdb.com",
            DB::table('sms_logs')->where('type', 'admin_incomplete_alert')->value('message'));
        $this->assertSame('done', DB::table('order_sms_jobs')->where('id', $job->id)->value('state'));
        $this->assertSame(0, DB::table('sms_logs')->where('type', 'order_abandoned')->count()); // customers get nothing

        $this->artisan('zabely:process-order-sms')->assertSuccessful();
        $this->assertCount(2, Http::recorded()); // done jobs are not sent again
    }

    public function test_failed_job_retries_with_backoff_and_gives_up_after_five(): void
    {
        $this->smsReply = ['response_code' => 1007, 'error_message' => 'Balance Insufficient'];
        $id = $this->order(['status' => 'abandoned', 'created_at' => now('UTC')->subMinutes(10)->format('Y-m-d H:i:s.u')]);
        DB::table('order_sms_jobs')->where('order_id', $id)->update(['due_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s.u')]);
        $this->artisan('zabely:process-order-sms');
        $job = DB::table('order_sms_jobs')->where('order_id', $id)->first();
        // process-order-sms keeps result.error || result.details: the 500 body's error comes first.
        $this->assertSame(['pending', 1, 'Internal server error'], [$job->state, (int) $job->attempts, $job->last_error]);
        $this->assertGreaterThan(now('UTC')->addMinute()->format('Y-m-d H:i:s'), $job->due_at);

        DB::table('order_sms_jobs')->where('id', $job->id)->update(['attempts' => 4, 'due_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s.u')]);
        $this->artisan('zabely:process-order-sms');
        $this->assertSame('failed', DB::table('order_sms_jobs')->where('id', $job->id)->value('state'));
    }

    public function test_old_jobs_expire_and_deleted_orders_are_skipped(): void
    {
        $id = $this->order(['status' => 'abandoned', 'created_at' => now('UTC')->subMinutes(10)->format('Y-m-d H:i:s.u')]);
        DB::table('order_sms_jobs')->where('order_id', $id)->update(['due_at' => now('UTC')->subMinute()->format('Y-m-d H:i:s.u')]);
        DB::table('orders')->where('id', $id)->update(['is_deleted' => 1]);
        $this->artisan('zabely:process-order-sms');
        $this->assertSame('done', DB::table('order_sms_jobs')->where('order_id', $id)->value('state'));
        $this->assertCount(0, Http::recorded());

        $old = $this->order(['status' => 'abandoned', 'customer_phone' => '8801999999999']);
        DB::table('order_sms_jobs')->where('order_id', $old)->update(['created_at' => now('UTC')->subDays(2)->format('Y-m-d H:i:s.u')]);
        $this->artisan('zabely:process-order-sms');
        $this->assertSame(['failed', 'expired: older than 1 day'], array_values((array) DB::table('order_sms_jobs')->where('order_id', $old)->first(['state', 'last_error'])));
    }

    public function test_send_sms_for_staff(): void
    {
        $h = $this->staff('admin');
        $this->postJson('/functions/v1/send-sms', ['phone' => '017-1234-5678', 'message' => 'Hello'], $h)
            ->assertOk()->assertJson(['success' => true, 'response' => ['response_code' => 202]]);
        Http::assertSent(fn (HttpRequest $r) => $r['number'] === '8801712345678' && $r['message'] === 'Hello');
        $this->assertSame('sent', DB::table('sms_logs')->value('status'));
        $this->postJson('/functions/v1/send-sms', ['phone' => '01712345678'], $h)->assertStatus(400)->assertJson(['error' => 'Phone and message are required']);
        $this->postJson('/functions/v1/send-sms', ['phone' => '1', 'message' => 'x'])->assertStatus(401);

        DB::table('site_settings')->where('key', 'sms_config')->delete();
        $this->postJson('/functions/v1/send-sms', ['phone' => '01712345678', 'message' => 'Hi'], $h)
            ->assertStatus(400)->assertJson(['error' => 'SMS service not configured']);
        $this->assertSame('SMS not configured', DB::table('sms_logs')->where('status', 'failed')->value('error_message'));
        $this->setting('sms_config', ['is_enabled' => false]);
        $this->postJson('/functions/v1/send-sms', ['phone' => '01712345678', 'message' => 'Hi'], $h)
            ->assertStatus(400)->assertJson(['error' => 'SMS notifications are disabled']);
    }

    public function test_sms_retries_only_when_the_provider_did_not_accept_the_connection(): void
    {
        $this->failConnects = 2; // two refused connections, then it goes through
        $r = \App\Support\Sms\BulkSmsBd::send('8801811111111', 'hi', 'KEY', 'SID');
        $this->assertTrue($r['success']);
        Http::assertSentCount(1);

        $this->failConnects = 5; // never connects: gives up after 3 tries, reports the failure
        $r = \App\Support\Sms\BulkSmsBd::send('8801811111111', 'hi', 'KEY', 'SID');
        $this->assertFalse($r['success']);
        $this->assertStringContainsString('Connection timed out', $r['error']);
        $this->assertSame(2, $this->failConnects);
    }
}
