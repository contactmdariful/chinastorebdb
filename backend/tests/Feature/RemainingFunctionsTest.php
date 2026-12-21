<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** customer-auth, manage-team, uddoktapay, low-stock-notification, sitemap, product feed, backfill-storage-cache. */
class RemainingFunctionsTest extends TestCase
{
    use RefreshDatabase;

    private array $replies = [];

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->setting('sms_config', ['api_key' => 'K', 'sender_id' => 'S', 'is_enabled' => true]);
        Http::fake(function ($request) {
            foreach ($this->replies as $fragment => $reply) {
                if (str_contains($request->url(), $fragment)) {
                    return is_callable($reply) ? $reply($request) : $reply;
                }
            }

            return str_contains($request->url(), 'bulksmsbd') ? Http::response(['response_code' => 202]) : Http::response([], 404);
        });
    }

    private function setting(string $key, array $value): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => $key, 'value' => json_encode($value)]], ['key'], ['value']);
    }

    private function fn(string $name, array $body, array $headers = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/functions/v1/$name", $body, $headers);
    }

    private function user(?string $role, string $password = 'Secret123'): array
    {
        $id = (string) Str::uuid();
        $email = ($role ?? 'nobody').'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt($password)]);
        if ($role) {
            DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        }

        return ['id' => $id, 'email' => $email, 'h' => ['Authorization' => 'Bearer '.$this->signIn($email, $password)]];
    }

    private function signIn(string $email, string $password): ?string
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => $password])->json('access_token');
    }

    private function lastOtp(): string
    {
        $sent = Http::recorded(fn ($r) => str_contains($r->url(), 'bulksmsbd'))->last();
        preg_match('/\d{6}/', $sent[0]['message'], $m);

        return $m[0];
    }

    // --- customer-auth --------------------------------------------------------------------------------

    public function test_customer_otp_sign_in_password_and_profile(): void
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '01712345678']);

        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '12'])->assertStatus(400);
        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertOk()->assertExactJson(['success' => true, 'sent' => true]);
        $otp = $this->lastOtp();
        $this->assertSame($otp, DB::table('customer_otps')->value('otp')); // the real live columns
        $this->fn('customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => '000000'])->assertStatus(400)->assertJson(['error' => 'Invalid OTP']);

        $r = $this->fn('customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => $otp])->assertOk();
        $this->assertTrue($r->json('needs_password_setup'));
        $token = $r->json('session.access_token');
        $this->assertNotEmpty($r->json('session.refresh_token'));
        $h = ['Authorization' => "Bearer $token"];
        $this->assertSame('01712345678@customer.local', $this->getJson('/auth/v1/user', $h)->json('email'));
        $this->assertSame($r->json('user_id'), DB::table('customers')->where('id', $customer)->value('auth_user_id'));
        $this->fn('customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => $otp])->assertStatus(400); // used

        $this->fn('customer-auth', ['action' => 'set-password', 'password' => 'abc'], $h)->assertStatus(400);
        $this->fn('customer-auth', ['action' => 'set-password', 'password' => 'Pass1234'], $h)->assertOk();
        $this->assertNotNull($this->signIn('01712345678@customer.local', 'Pass1234'));

        // A later OTP sign-in keeps the password (the live code replaced it with a random one).
        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertOk();
        $again = $this->fn('customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => $this->lastOtp()])->assertOk();
        $this->assertFalse($again->json('needs_password_setup'));
        $this->assertNotNull($this->signIn('01712345678@customer.local', 'Pass1234'));

        $this->fn('customer-auth', ['action' => 'get-profile'], $h)->assertOk()->assertJsonPath('profile.name', 'Rahim');
        $this->fn('customer-auth', ['action' => 'update-profile', 'name' => ' Rahim Uddin ', 'city' => 'Dhaka'], $h)->assertOk();
        $this->assertSame(['Rahim Uddin', 'Dhaka'], array_values((array) DB::table('customers')->where('id', $customer)->first(['name', 'city'])));
        $this->fn('customer-auth', ['action' => 'update-profile'], $h)->assertStatus(400);
        $this->fn('customer-auth', ['action' => 'get-profile'])->assertStatus(401);

        $this->fn('customer-auth', ['action' => 'change-password', 'current_password' => 'wrong', 'new_password' => 'Next1234'], $h)->assertStatus(400)
            ->assertJson(['error' => 'Current password is incorrect']);
        $this->fn('customer-auth', ['action' => 'change-password', 'current_password' => 'Pass1234', 'new_password' => 'Next1234'], $h)->assertOk();
        $this->assertNotNull($this->signIn('01712345678@customer.local', 'Next1234'));

        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertOk();
        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertStatus(429); // 3 per 10 minutes
        $this->fn('customer-auth', ['action' => 'reset-password', 'phone' => '01712345678', 'otp' => $this->lastOtp(), 'new_password' => 'Reset123'])->assertOk();
        $this->assertNotNull($this->signIn('01712345678@customer.local', 'Reset123'));
    }

    public function test_otp_attempt_limit_and_checkout_otp(): void
    {
        $this->fn('customer-auth', ['action' => 'send-otp', 'phone' => '01812345678'])->assertOk();
        for ($i = 0; $i < 5; $i++) {
            $this->fn('customer-auth', ['action' => 'verify-checkout-otp', 'phone' => '01812345678', 'otp' => '000000'])->assertJson(['error' => 'Invalid OTP']);
        }
        $this->fn('customer-auth', ['action' => 'verify-checkout-otp', 'phone' => '01812345678', 'otp' => $this->lastOtp()])
            ->assertStatus(400)->assertJson(['error' => 'Too many attempts. Please request a new OTP.']);
        DB::table('customer_otps')->delete();
        $this->fn('customer-auth', ['action' => 'verify-checkout-otp', 'phone' => '01812345678', 'otp' => '123456'])->assertJson(['error' => 'No OTP found. Please request a new one.']);
        $this->fn('customer-auth', ['action' => 'nope'])->assertStatus(400)->assertJson(['error' => 'Invalid action']);
    }

    public function test_auto_register_links_only_the_same_phones_customer(): void
    {
        $own = (string) Str::uuid();
        $other = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $own, 'name' => 'Me', 'phone' => '8801712345678']);
        DB::table('customers')->insert(['id' => $other, 'name' => 'Someone else', 'phone' => '8801999999999']);
        $r = $this->fn('customer-auth', ['action' => 'auto-register', 'phone' => '01712345678', 'customer_id' => $own])->assertOk();
        $this->assertFalse($r->json('existing'));
        $this->assertSame($r->json('user_id'), DB::table('customers')->where('id', $own)->value('auth_user_id'));
        $again = $this->fn('customer-auth', ['action' => 'auto-register', 'phone' => '01712345678', 'customer_id' => $other])->assertOk();
        $this->assertTrue($again->json('existing'));
        $this->assertNull(DB::table('customers')->where('id', $other)->value('auth_user_id'));
    }

    // --- manage-team --------------------------------------------------------------------------------

    public function test_team_management_and_role_limits(): void
    {
        $admin = $this->user('admin');
        $this->fn('manage-team', ['action' => 'invite'], $this->user('staff')['h'])->assertStatus(403);
        $this->fn('manage-team', ['action' => 'invite', 'email' => 'new@chinastorebdb.com', 'password' => 'Team1234', 'role' => 'super_admin'], $admin['h'])->assertStatus(403);
        $r = $this->fn('manage-team', ['action' => 'invite', 'email' => 'New@chinastorebdb.com', 'password' => 'Team1234', 'role' => 'staff'], $admin['h'])->assertOk();
        $uid = $r->json('user_id');
        $this->assertSame(['New', 'New', 1], array_values((array) DB::table('team_profiles')->where('user_id', $uid)->first(['full_name', 'display_name', 'is_active'])));
        $this->assertNotNull($this->signIn('new@chinastorebdb.com', 'Team1234'));
        $this->fn('manage-team', ['action' => 'invite', 'email' => 'new@chinastorebdb.com', 'password' => 'Team1234', 'role' => 'staff'], $admin['h'])->assertStatus(400);

        // An admin cannot hand out super_admin, not even to themselves.
        $this->fn('manage-team', ['action' => 'update', 'user_id' => $admin['id'], 'role' => 'super_admin'], $admin['h'])->assertStatus(403);
        $this->assertFalse(DB::table('user_roles')->where('user_id', $admin['id'])->where('role', 'super_admin')->exists());
        $this->fn('manage-team', ['action' => 'update', 'user_id' => $uid, 'role' => 'manager', 'display_name' => 'Nadia', 'is_active' => false], $admin['h'])->assertOk();
        $this->assertSame(['manager'], DB::table('user_roles')->where('user_id', $uid)->pluck('role')->all());
        $this->assertSame(['Nadia', 0], array_values((array) DB::table('team_profiles')->where('user_id', $uid)->first(['display_name', 'is_active'])));

        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $uid, 'phone' => '01700000000'], $admin['h'])->assertOk();
        // The full Edit-profile form (the live table lacked these columns, so this save always failed).
        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $uid, 'display_name' => ' Nadia K ', 'phone' => '01799924600',
            'designation' => 'Admin', 'address' => '', 'emergency_contact' => '01799924600', 'notes' => 'night shift'], $admin['h'])
            ->assertOk()->assertJsonPath('profile.designation', 'Admin')->assertJsonPath('profile.display_name', 'Nadia K');
        $row = DB::table('team_profiles')->where('user_id', $uid)->first();
        $this->assertSame(['Nadia K', 'Nadia K', null, '01799924600', 'night shift'], [$row->display_name, $row->full_name, $row->address, $row->emergency_contact, $row->notes]);
        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $uid, 'phone' => str_repeat('1', 51)], $admin['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $uid, 'display_name' => '  '], $admin['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $uid, 'avatar_url' => 'javascript:alert(1)'], $admin['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'update', 'user_id' => $admin['id'], 'is_active' => false], $admin['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'reset_password', 'user_id' => $uid, 'new_password' => 'Fresh123'], $admin['h'])->assertOk();
        $this->assertNotNull($this->signIn('new@chinastorebdb.com', 'Fresh123'));
        $this->fn('manage-team', ['action' => 'get_emails', 'user_ids' => [$uid]], $admin['h'])->assertOk()->assertJson(['emails' => [$uid => 'new@chinastorebdb.com']]);

        $super = $this->user('super_admin');
        $this->fn('manage-team', ['action' => 'reset_password', 'user_id' => $super['id'], 'new_password' => 'Hacked123'], $admin['h'])->assertStatus(403);
        $this->fn('manage-team', ['action' => 'remove', 'user_id' => $super['id']], $admin['h'])->assertStatus(403);
        $this->fn('manage-team', ['action' => 'update', 'user_id' => $uid, 'role' => 'super_admin'], $super['h'])->assertOk();
        $this->fn('manage-team', ['action' => 'remove', 'user_id' => $uid], $admin['h'])->assertStatus(403); // now a super admin
        $this->fn('manage-team', ['action' => 'invite', 'email' => 'x@y.com', 'password' => 'Team1234', 'role' => 'wizard'], $admin['h'])->assertStatus(400);
    }

    public function test_every_team_member_can_edit_their_own_profile_and_password(): void
    {
        $staff = $this->user('support');
        $this->fn('manage-team', ['action' => 'get_own_profile'], $staff['h'])->assertOk()
            ->assertJsonPath('profile.email', $staff['email'])->assertJsonPath('profile.roles', ['support']);
        $this->fn('manage-team', ['action' => 'update_own_profile', 'display_name' => 'Rafi', 'phone' => '01700000001', 'designation' => 'Support lead',
            'avatar_url' => '/storage/v1/object/public/team-avatars/'.$staff['id'].'/a.webp', 'is_active' => false, 'user_id' => 'someone-else'], $staff['h'])
            ->assertOk()->assertJsonPath('profile.display_name', 'Rafi');
        $row = DB::table('team_profiles')->where('user_id', $staff['id'])->first();
        $this->assertSame(['Rafi', 'Rafi', 'Support lead', 1], [$row->display_name, $row->full_name, $row->designation, (int) $row->is_active]);
        // Still no access to anyone else's profile or the team actions.
        $this->fn('manage-team', ['action' => 'update_profile', 'user_id' => $staff['id'], 'phone' => '1'], $staff['h'])->assertStatus(403);

        $this->fn('manage-team', ['action' => 'change_own_password', 'current_password' => 'wrong', 'new_password' => 'Newpass1'], $staff['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'change_own_password', 'current_password' => 'Secret123', 'new_password' => '123'], $staff['h'])->assertStatus(400);
        $this->fn('manage-team', ['action' => 'change_own_password', 'current_password' => 'Secret123', 'new_password' => 'Newpass1'], $staff['h'])->assertOk();
        $this->assertNotNull($this->signIn($staff['email'], 'Newpass1'));

        // Customers (no team role) have no team profile.
        $this->fn('manage-team', ['action' => 'get_own_profile'], $this->user(null)['h'])->assertStatus(403);
    }

    // --- uddoktapay -----------------------------------------------------------------------------------

    public function test_uddoktapay_off_create_and_a_forged_webhook(): void
    {
        $this->fn('uddoktapay', ['action' => 'create'])->assertStatus(400)->assertJson(['message' => 'Online payments are not enabled']);
        $this->setting('payment_gateway', ['is_enabled' => true, 'uddoktapay_api_url' => 'https://pay.example.com/api']);
        $this->setting('payment_gateway_secrets', ['uddoktapay_api_key' => 'UP-KEY']);
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'R', 'phone' => '8801712345678']);
        $order = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $order, 'order_number' => '300', 'customer_id' => $customer, 'customer_name' => 'R', 'customer_phone' => '8801712345678',
            'customer_address' => 'x', 'shipping_zone' => 'inside_dhaka', 'status' => 'pending', 'subtotal' => 1000, 'total' => 1060,
            'requires_advance_payment' => 1, 'advance_payment_amount' => 200, 'advance_payment_status' => 'pending']);

        $this->replies = ['checkout-v2' => Http::response(['status' => true, 'payment_url' => 'https://pay.example.com/p/1', 'invoice_id' => 'INV1'])];
        $this->fn('uddoktapay', ['action' => 'create', 'order_id' => $order, 'amount' => 500])->assertStatus(400)->assertJson(['message' => 'Amount mismatch']);
        $this->fn('uddoktapay', ['action' => 'create', 'order_id' => $order, 'amount' => 200])->assertOk()->assertJson(['payment_url' => 'https://pay.example.com/p/1']);
        $this->assertSame(['uddoktapay', 'pending', 'INV1'], array_values((array) DB::table('payments')->first(['method', 'status', 'transaction_id'])));
        Http::assertSent(fn ($r) => str_contains($r->url(), 'checkout-v2') && $r->hasHeader('RT-UDDOKTAPAY-API-KEY', 'UP-KEY')
            && $r['webhook_url'] === rtrim(config('app.url'), '/').'/functions/v1/uddoktapay?action=webhook');

        // Forged webhook: UddoktaPay says the invoice is not paid → nothing changes.
        $this->replies = ['verify-payment' => Http::response(['status' => 'PENDING', 'metadata' => ['order_id' => $order]])];
        $this->fn('uddoktapay', ['action' => 'webhook', 'status' => 'COMPLETED', 'invoice_id' => 'INV1', 'metadata' => ['order_id' => $order]])->assertOk();
        $this->assertSame(['pending', 'pending'], array_values((array) DB::table('orders')->where('id', $order)->first(['status', 'advance_payment_status'])));

        $this->replies = ['verify-payment' => Http::response(['status' => 'COMPLETED', 'metadata' => ['order_id' => $order]])];
        $this->fn('uddoktapay', ['action' => 'verify', 'invoice_id' => 'INV1'])->assertOk()->assertJson(['status' => 'COMPLETED', 'order_number' => '300']);
        $this->assertSame(['confirmed', 'paid', 'INV1'], array_values((array) DB::table('orders')->where('id', $order)->first(['status', 'advance_payment_status', 'payment_transaction_id'])));
        $this->assertSame('completed', DB::table('payments')->value('status'));
        $this->fn('uddoktapay', ['action' => 'verify', 'invoice_id' => 'INV1'])->assertStatus(400); // no longer pending
    }

    // --- low stock, sitemap, feed, backfill ---------------------------------------------------------

    public function test_low_stock_alert_is_staff_only(): void
    {
        $this->setting('inventory_alerts', ['is_enabled' => true, 'admin_phone' => '01711111111', 'low_stock_threshold' => 5,
            'critical_stock_threshold' => 1, 'notify_on_critical' => true, 'notify_on_low' => true]);
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'stock' => 0]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'stock' => 4]);
        $this->fn('low-stock-notification', [])->assertStatus(401);
        $this->fn('low-stock-notification', [], ['Authorization' => 'Bearer public-anon-key'])->assertStatus(401);
        $h = $this->user('staff')['h'];
        $this->fn('low-stock-notification', [], $h)->assertOk()->assertExactJson(['success' => true, 'message' => 'Sent 2/2 notifications', 'criticalCount' => 1, 'lowStockCount' => 1]);
        $this->assertSame(['CRITICAL stock: 1 item(s). Rack (Default): 0. chinastorebdb.com', 'LOW stock: 1 item(s). Rack (Default): 4. chinastorebdb.com'],
            DB::table('sms_logs')->orderBy('created_at')->pluck('message')->all());
        $this->fn('low-stock-notification', ['action' => 'setup-cron', 'hour' => 9, 'minute' => 30], $h)->assertOk()->assertJson(['cron_expression' => '30 3 * * *', 'bst_time' => '09:30 BST']);
    }

    public function test_sitemap_feed_and_backfill(): void
    {
        $brand = (string) Str::uuid();
        DB::table('brands')->insert(['id' => $brand, 'name' => 'Acme & Co', 'slug' => 'acme']);
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack <Pro>', 'slug' => 'rack', 'price' => 450, 'compare_price' => 600, 'sku' => 'RK-1',
            'brand_id' => $brand, 'description_en' => '<p>Strong   steel</p>']);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'image_url' => 'https://chinastorebdb.com/storage/v1/object/public/p/a.webp', 'sort_order' => 0]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'stock' => 3]);
        DB::table('products')->insert(['id' => (string) Str::uuid(), 'name_en' => 'No image', 'slug' => 'no-image', 'price' => 10]);

        $xml = $this->get('/sitemap.xml')->assertOk()->assertHeader('Content-Type', 'application/xml')->getContent();
        // no storefront: only "/", landing pages and static pages are listed
        $this->assertStringContainsString('<loc>https://chinastorebdb.com/</loc>', $xml);
        $this->assertStringNotContainsString('/product/', $xml);
        $this->assertStringNotContainsString('/brand/', $xml);
        $this->assertSame($xml, $this->get('/functions/v1/generate-sitemap')->getContent());

        $feed = $this->get('/functions/v1/generate-product-feed')->assertOk()->getContent();
        $this->assertStringContainsString('<g:title>Rack &lt;Pro&gt;</g:title>', $feed);
        $this->assertStringContainsString('<g:price>600.00 BDT</g:price>', $feed);
        $this->assertStringContainsString('<g:sale_price>450.00 BDT</g:sale_price>', $feed);
        $this->assertStringContainsString('<g:brand>Acme &amp; Co</g:brand>', $feed);
        $this->assertStringContainsString('<g:description>Strong steel</g:description>', $feed);
        $this->assertStringNotContainsString('No image', $feed);
        $csv = explode("\n", $this->get('/functions/v1/generate-product-feed?format=csv')->getContent());
        $this->assertSame("RK-1\tRack <Pro>", implode("\t", array_slice(explode("\t", $csv[1]), 0, 2)));

        $admin = $this->user('admin');
        $this->fn('backfill-storage-cache', [], $this->user('staff')['h'])->assertStatus(403);
        $this->fn('backfill-storage-cache', ['buckets' => ['branding']], $admin['h'])->assertOk()
            ->assertJson(['ok' => true, 'buckets' => [['bucket' => 'branding', 'updated' => 0, 'errors' => []]]]);
    }
}
