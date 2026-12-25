<?php

namespace Tests\Feature;

use App\Support\Db\Rows;
use App\Support\Rest\TableMeta;
use App\Support\Sms\OrderNotifier;
use App\Support\WhatsApp\WhatsApp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** WhatsApp through the shop's linked number: queue, scheduler sending, order messages, OTP and the admin function. */
class WhatsAppTest extends TestCase
{
    use RefreshDatabase;

    /** What the fake connector answers: state for /status, result for /send. */
    private string $state = 'connected';

    private array $sendReply = ['ok' => true, 'id' => 'M1'];

    private string $product;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        config(['services.whatsapp.dir' => sys_get_temp_dir().'/wa-test-'.Str::random(6)]);
        Cache::flush();
        DB::table('storefront_revision')->insertOrIgnore(['id' => 1, 'rev' => 1]);
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Shoe Rack', 'slug' => 'rack', 'price' => 500]);
        Http::fake([
            'localhost/status' => fn () => Http::response(['ok' => true, 'state' => $this->state, 'qr' => $this->state === 'qr' ? 'QR-DATA' : null, 'phone' => '8801999999999', 'build' => 'b1']),
            'localhost/send' => fn () => Http::response($this->sendReply),
            'localhost/*' => Http::response(['ok' => true, 'state' => $this->state]),
            'bulksmsbd.net/*' => Http::response(['response_code' => 202]),
        ]);
    }

    private function setting(string $key, array $value): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => $key, 'value' => json_encode($value)]], ['key'], ['value']);
    }

    private function enable(array $extra = []): void
    {
        WhatsApp::saveConfig(['enabled' => true, 'admin_phones' => ['01811111111']] + $extra);
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    private function order(array $o = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678']);
        $row = Rows::insert('orders', array_merge(['customer_id' => $customer, 'customer_name' => 'Rahim Uddin', 'customer_phone' => '01712345678',
            'customer_address' => 'Mirpur 10, Dhaka', 'shipping_zone' => 'inside_dhaka', 'subtotal' => 500, 'shipping_cost' => 60, 'total' => 560], $o));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $row['id'], 'product_id' => $this->product, 'product_name' => 'Shoe Rack', 'product_price' => 500, 'quantity' => 2]);

        return $row['id'];
    }

    private function sends(): array
    {
        return Http::recorded()->filter(fn ($p) => str_ends_with($p[0]->url(), '/send'))->map(fn ($p) => json_decode($p[0]->body(), true))->values()->all();
    }

    public function test_nothing_is_queued_while_whatsapp_is_off(): void
    {
        $id = $this->order();
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true);
        $this->assertSame(0, DB::table('whatsapp_messages')->count());
        $this->assertSame(0, WhatsApp::dispatchDue(5, 0));
    }

    public function test_new_order_alerts_admins_and_customer_messages_follow_their_switches(): void
    {
        $this->enable();
        $id = $this->order();
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true);
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true); // twice: still one
        $rows = DB::table('whatsapp_messages')->get();
        $this->assertCount(1, $rows); // customer messages are off by default
        $this->assertSame(['admin_new_order', '8801811111111'], [$rows[0]->kind, $rows[0]->phone]);
        $this->assertStringContainsString('#'.DB::table('orders')->where('id', $id)->value('order_number'), $rows[0]->body);
        $this->assertStringContainsString('• Shoe Rack × 2', $rows[0]->body);
        $this->assertStringContainsString('৳560', $rows[0]->body);

        // The customer "order received" message switched on, with an edited text.
        WhatsApp::saveConfig(['events' => ['order_pending' => ['on' => true, 'body' => 'Hi {{name}}, order {{order_number}} total {{total}}']]]);
        $id2 = $this->order();
        OrderNotifier::handle(['order_id' => $id2, 'new_status' => 'pending', 'order_created' => true], true);
        $c = DB::table('whatsapp_messages')->where('kind', 'order_pending')->first();
        $n = DB::table('orders')->where('id', $id2)->value('order_number');
        $this->assertSame(["Hi Rahim, order $n total 560", '8801712345678'], [$c->body, $c->phone]);
    }

    public function test_admin_alert_has_courier_rating_products_and_bill(): void
    {
        $this->enable();
        DB::table('fraud_check_cache')->insert(['id' => (string) Str::uuid(), 'phone' => '8801712345678', 'rating' => 85, 'total_deliveries' => 20,
            'successful_deliveries' => 17, 'failed_deliveries' => 3, 'source' => 'courier', 'expires_at' => now()->addDay(), 'is_fallback' => 0]);
        $earlier = $this->order(['status' => 'delivered']);
        $id = $this->order();
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true);
        $body = DB::table('whatsapp_messages')->where('kind', 'admin_new_order')->value('body');
        $this->assertStringContainsString('👤 নাম: Rahim Uddin', $body);
        $this->assertStringContainsString('📞 মোবাইল: 01712345678', $body);
        $this->assertStringContainsString('📍 ঠিকানা: Mirpur 10, Dhaka', $body);
        $this->assertStringContainsString('✅ 85% — মোট 20, ডেলিভারি 17, বাতিল/ফেরত 3', $body);
        $this->assertStringContainsString('আগের অর্ডার: 1 (ডেলিভারি 1', $body);
        $this->assertStringContainsString('• Shoe Rack × 2 = ৳1000', $body);
        $this->assertStringContainsString('ডেলিভারি চার্জ: ৳60', $body);
        $this->assertStringContainsString('মোট বিল: ৳560', $body);
        $this->assertStringNotContainsString('{{', $body);
        $this->assertNotNull($earlier);
    }

    public function test_incomplete_alert_lists_the_saved_cart_and_a_new_customer(): void
    {
        $this->enable();
        $id = $this->order(['status' => 'abandoned', 'order_number' => null, 'created_at' => now()->subMinutes(10),
            'notes' => json_encode(['source' => 'abandoned_checkout', 'cart_data' => [['productId' => 'x', 'productName' => 'Stool', 'price' => 790, 'quantity' => 1, 'color' => 'Black']]])]);
        DB::table('order_items')->where('order_id', $id)->delete();
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'abandoned'], true);
        $body = DB::table('whatsapp_messages')->where('kind', 'admin_incomplete')->value('body');
        $this->assertStringContainsString('• Stool (Black) × 1 = ৳790', $body);
        $this->assertStringContainsString('নতুন কাস্টমার', $body);
        $this->assertStringContainsString('অসম্পূর্ণ অর্ডার', $body);
    }

    public function test_a_saved_copy_of_the_old_default_text_follows_the_new_one(): void
    {
        $old = "🛒 নতুন অর্ডার #{{order_number}}\n\nনাম: {{name}}\nফোন: {{phone}}\nঠিকানা: {{address}}\n{{items}}\nমোট: ৳{{total}}\n\n{{admin_url}}";
        $this->setting(WhatsApp::SETTING, ['enabled' => true, 'events' => ['admin_new_order' => ['on' => true, 'body' => $old], 'admin_incomplete' => ['on' => true, 'body' => 'My own {{name}}']]]);
        $cfg = WhatsApp::config();
        $this->assertStringContainsString('{{courier_rating}}', $cfg['events']['admin_new_order']['body']);
        $this->assertSame('My own {{name}}', $cfg['events']['admin_incomplete']['body']); // edited by hand: kept
    }

    public function test_courier_rating_warmup_fills_missing_phones_once(): void
    {
        $this->order(['status' => 'abandoned', 'order_number' => null]);
        $this->assertSame(1, \App\Support\Courier\RatingWarmup::sweep(10));
        $this->assertSame(1, DB::table('fraud_check_cache')->where('phone', '8801712345678')->count());
        $this->assertSame(0, \App\Support\Courier\RatingWarmup::sweep(10)); // cached now, and tried once anyway
    }

    public function test_shipped_message_has_the_tracking_link_and_stale_statuses_are_skipped(): void
    {
        $this->enable(['events' => ['order_shipped' => ['on' => true]]]);
        $courier = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $courier, 'name' => 'Steadfast', 'code' => 'steadfast']);
        $id = $this->order(['status' => 'shipped', 'courier_id' => $courier, 'tracking_code' => 'SFR123']);
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'confirmed'], false); // the order already moved on
        $this->assertSame(0, DB::table('whatsapp_messages')->count());
        OrderNotifier::handle(['order_id' => $id, 'new_status' => 'shipped'], false);
        $body = DB::table('whatsapp_messages')->value('body');
        $this->assertStringContainsString('SFR123', $body);
        $this->assertStringContainsString('https://steadfast.com.bd/t/SFR123', $body);
    }

    public function test_scheduler_sends_admin_first_honours_the_daily_limit_and_never_retries_no_whatsapp(): void
    {
        $this->enable(['daily_limit' => 2]);
        WhatsApp::queue('order_confirmed', 'k1', '01700000001', 'one');
        WhatsApp::queue('admin_new_order', 'k2', '01700000002', 'two');
        WhatsApp::queue('order_confirmed', 'k3', '01700000003', 'three');
        $this->assertFalse(WhatsApp::queue('order_confirmed', 'k1', '01700000001', 'again')); // same event key
        DB::table('whatsapp_messages')->where('event_key', 'k1')->update(['next_attempt_at' => now()->subMinutes(3)]);
        DB::table('whatsapp_messages')->where('event_key', 'k3')->update(['next_attempt_at' => now()->subMinute()]);
        $this->assertSame(2, WhatsApp::dispatchDue(5, 0));
        $this->assertSame(['two', 'one'], array_column($this->sends(), 'text'));
        $this->assertSame('queued', DB::table('whatsapp_messages')->where('event_key', 'k3')->value('status')); // limit reached

        $this->sendReply = ['ok' => false, 'error' => 'not_on_whatsapp'];
        DB::table('whatsapp_messages')->update(['sent_at' => now()->subDays(2)]); // a new day
        WhatsApp::dispatchDue(5, 0);
        $this->assertSame('no_whatsapp', DB::table('whatsapp_messages')->where('event_key', 'k3')->value('status'));
    }

    public function test_disconnected_keeps_messages_failures_retry_and_old_ones_expire(): void
    {
        $this->enable();
        $this->state = 'connecting';
        WhatsApp::queue('order_confirmed', 'k1', '01700000001', 'one');
        $this->assertSame(0, WhatsApp::dispatchDue(5, 0));
        $this->assertSame('queued', DB::table('whatsapp_messages')->value('status'));

        $this->state = 'connected';
        $this->sendReply = ['ok' => false, 'error' => 'send_failed'];
        WhatsApp::dispatchDue(5, 0);
        $row = DB::table('whatsapp_messages')->first();
        $this->assertSame(['queued', 1], [$row->status, (int) $row->attempts]);

        WhatsApp::queue('order_confirmed', 'k2', '01700000002', 'old');
        DB::table('whatsapp_messages')->where('event_key', 'k2')->update(['created_at' => now()->subDays(2)]);
        DB::table('whatsapp_messages')->where('event_key', 'k1')->update(['status' => 'sending', 'next_attempt_at' => now()->subMinutes(20)]);
        WhatsApp::dispatchDue(5, 0);
        $this->assertSame('expired', DB::table('whatsapp_messages')->where('event_key', 'k2')->value('status'));
        $this->assertSame('failed', DB::table('whatsapp_messages')->where('event_key', 'k1')->value('status')); // interrupted: never resent
    }

    public function test_otp_by_whatsapp_only_when_connected_and_the_code_is_not_logged(): void
    {
        DB::table('customers')->insert(['id' => (string) Str::uuid(), 'name' => 'Rahim', 'phone' => '01712345678']);
        $this->postJson('/functions/v1/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678', 'channel' => 'whatsapp'])->assertStatus(400);
        $this->enable();
        $this->setting('sms_config', ['api_key' => 'K', 'sender_id' => 'S', 'is_enabled' => true]);
        $this->postJson('/functions/v1/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])
            ->assertOk()->assertExactJson(['success' => true, 'sent' => true, 'whatsapp_available' => true]);
        $this->postJson('/functions/v1/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678', 'channel' => 'whatsapp'])
            ->assertOk()->assertExactJson(['success' => true, 'sent' => true, 'channel' => 'whatsapp']);
        $otp = DB::table('customer_otps')->orderByDesc('created_at')->value('otp');
        $this->assertStringContainsString($otp, $this->sends()[0]['text']);
        $this->assertSame('(hidden)', DB::table('whatsapp_messages')->where('kind', 'otp')->value('body'));
        $this->postJson('/functions/v1/customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => $otp])->assertOk();
    }

    public function test_admin_function_settings_test_and_staff_can_send_an_order_message(): void
    {
        $this->postJson('/functions/v1/whatsapp', ['action' => 'overview'])->assertStatus(401);
        $staff = $this->user('staff');
        $this->withHeaders($staff)->postJson('/functions/v1/whatsapp', ['action' => 'overview'])->assertStatus(403);
        $this->withHeaders($staff)->postJson('/functions/v1/whatsapp', ['action' => 'save', 'config' => ['enabled' => true]])->assertStatus(403);

        $admin = $this->user('admin');
        $this->withHeaders($admin)->postJson('/functions/v1/whatsapp', ['action' => 'save', 'config' => ['admin_phones' => ['123']]])->assertStatus(400);
        $this->withHeaders($admin)->postJson('/functions/v1/whatsapp', ['action' => 'save', 'config' => ['enabled' => true, 'daily_limit' => 150,
            'events' => ['order_confirmed' => ['on' => true]]]])->assertOk()->assertJsonPath('config.daily_limit', 150)->assertJsonPath('config.events.order_confirmed.on', true);
        $o = $this->withHeaders($admin)->postJson('/functions/v1/whatsapp', ['action' => 'overview'])->assertOk();
        $this->assertSame('connected', $o->json('status.state'));
        $this->assertArrayNotHasKey('token', $o->json());
        $this->withHeaders($admin)->postJson('/functions/v1/whatsapp', ['action' => 'test', 'phone' => '01712345678'])->assertOk()->assertJson(['result' => 'sent']);

        $id = $this->order();
        $staff = $this->user('staff');
        $this->withHeaders($staff)->postJson('/functions/v1/whatsapp', ['action' => 'send_order', 'order_id' => $id, 'text' => 'Invoice #1', 'kind' => 'invoice'])
            ->assertOk()->assertJson(['result' => 'sent']);
        $this->assertSame(['manual_invoice', $id], array_values((array) DB::table('whatsapp_messages')->where('kind', 'manual_invoice')->first(['kind', 'order_id'])));
        $this->assertSame('8801712345678', $this->sends()[1]['to']);

        $this->state = 'connecting';
        $this->sendReply = ['ok' => false, 'error' => 'not_connected'];
        $this->withHeaders($staff)->postJson('/functions/v1/whatsapp', ['action' => 'send_order', 'order_id' => $id, 'text' => 'x'])
            ->assertStatus(502)->assertJson(['result' => 'not_connected']);
    }

    public function test_watch_stops_the_connector_when_switched_off(): void
    {
        $this->assertSame('stopped', WhatsApp::watch()); // running (fake answers) but off
        $this->enable();
        $this->state = 'qr';
        Cache::put('whatsapp:pair', true, 60);
        config(['services.whatsapp.node' => '/bin/true']);
        // the fake connector answers with build b1, the bundle may be missing in tests: no restart then
        $this->assertContains(WhatsApp::watch(), ['qr', 'restarted']);
    }
}
