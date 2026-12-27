<?php

namespace Tests\Feature;

use App\Support\Mail\SiteMail;
use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The shop's own SMTP e-mail: settings (password write-only), queue once per event, retries, order mails, admin-only function. */
class SiteMailTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        \Illuminate\Support\Facades\Http::fake(); // the staff alert looks up the courier rating: no network in tests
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

    /** A server nobody listens on: every send fails fast, which is what the retry path needs. */
    private function brokenSmtp(array $extra = []): void
    {
        SiteMail::saveConfig(array_merge(['enabled' => true, 'host' => '127.0.0.1', 'port' => 1, 'username' => 'shopmailer', 'password' => 'hunter2-secret',
            'from_address' => 'shop@example.com', 'from_name' => 'Shop', 'alert_emails' => ['boss@example.com']], $extra));
    }

    private function order(array $o = []): object
    {
        $cust = DB::table('customers')->where('phone', '8801712345678')->value('id');
        if (! $cust) {
            $cust = (string) Str::uuid();
            DB::table('customers')->insert(['id' => $cust, 'name' => 'Rafi', 'phone' => '8801712345678']);
        }
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'customer_id' => $cust, 'order_number' => '1001', 'status' => 'pending', 'customer_name' => 'Rafi Ahmed',
            'customer_phone' => '8801712345678', 'customer_address' => 'Dhaka', 'subtotal' => 900, 'shipping_cost' => 60, 'total' => 960], $o));

        return DB::table('orders')->where('id', $id)->first();
    }

    public function test_defaults_are_off_and_save_checks_input(): void
    {
        $c = SiteMail::config();
        $this->assertFalse($c['enabled']);
        $this->assertFalse($c['has_password']);
        $this->assertSame(587, $c['port']);
        $this->assertFalse($c['events']['order_pending']['on']);
        foreach ([['host' => 'not a host!'], ['from_address' => 'nope'], ['enabled' => true], ['alert_emails' => ['bad']]] as $bad) {
            try {
                SiteMail::saveConfig($bad);
                $this->fail('accepted '.json_encode($bad));
            } catch (\InvalidArgumentException) {
                $this->assertTrue(true);
            }
        }
        $this->assertFalse(SiteMail::ready());
    }

    public function test_password_is_encrypted_and_never_returned(): void
    {
        $this->brokenSmtp();
        $stored = DB::table('mail_settings')->where('key', 'password_enc')->value('value');
        $this->assertNotSame('hunter2-secret', $stored);
        $this->assertStringNotContainsString('hunter2', json_encode(SiteMail::config()));
        $this->assertTrue(SiteMail::config()['has_password']);
        // Saving other fields without a password keeps it.
        SiteMail::saveConfig(['port' => 465, 'encryption' => 'ssl']);
        $this->assertTrue(SiteMail::config()['has_password']);
        $this->assertSame('ssl', SiteMail::config()['encryption']);
        SiteMail::saveConfig(['clear_password' => true]);
        $this->assertFalse(SiteMail::config()['has_password']);
    }

    public function test_only_admins_reach_the_function_and_never_see_the_password(): void
    {
        $this->postJson('/functions/v1/site-mail', ['action' => 'get'])->assertStatus(401);
        $this->postJson('/functions/v1/site-mail', ['action' => 'get'], $this->user('staff'))->assertStatus(403);
        $admin = $this->user('admin');
        $this->postJson('/functions/v1/site-mail', ['action' => 'save', 'config' => ['host' => 'mail.example.com', 'from_address' => 'shop@example.com', 'password' => 'p4ssw0rd!']], $admin)
            ->assertOk()->assertJsonPath('config.has_password', true)->assertJsonMissingPath('config.password');
        $this->postJson('/functions/v1/site-mail', ['action' => 'save', 'config' => ['host' => 'bad host']], $admin)->assertStatus(422);
        $this->postJson('/functions/v1/site-mail', ['action' => 'test', 'to' => 'nope'], $admin)->assertStatus(422);
        $this->postJson('/functions/v1/site-mail', ['action' => 'log'], $admin)->assertOk()->assertJsonStructure(['counts', 'messages', 'sent_today']);
    }

    public function test_test_mail_failure_names_the_problem_without_the_password(): void
    {
        $this->brokenSmtp();
        $r = $this->postJson('/functions/v1/site-mail', ['action' => 'test', 'to' => 'me@example.com'], $this->user('admin'))->assertOk();
        $this->assertFalse($r->json('ok'));
        $this->assertNotSame('', (string) $r->json('error'));
        $this->assertStringNotContainsString('hunter2-secret', (string) $r->json('error'));
    }

    public function test_queue_sends_once_per_event_and_retries_then_fails(): void
    {
        $this->brokenSmtp();
        $this->assertTrue(SiteMail::queue('order_pending', 'order:1:pending', 'a@example.com', 'Hi', 'Body'));
        $this->assertFalse(SiteMail::queue('order_pending', 'order:1:pending', 'a@example.com', 'Hi', 'Body'));
        $this->assertFalse(SiteMail::queue('x', 'bad', 'not-an-email', 'Hi', 'Body'));
        for ($i = 1; $i <= SiteMail::MAX_ATTEMPTS; $i++) {
            $this->assertSame(0, SiteMail::dispatchDue());
            $m = DB::table('mail_messages')->first();
            $this->assertSame($i, (int) $m->attempts);
            $this->assertSame($i < SiteMail::MAX_ATTEMPTS ? 'queued' : 'failed', $m->status);
            $this->assertStringNotContainsString('hunter2-secret', (string) $m->last_error);
            DB::table('mail_messages')->update(['next_attempt_at' => now()->subMinute()]); // skip the wait
        }
        // A failed mail can be put back once more by an admin.
        $this->assertTrue(SiteMail::retry((string) DB::table('mail_messages')->value('id')));
        $this->assertSame('queued', DB::table('mail_messages')->value('status'));
    }

    public function test_nothing_is_sent_while_switched_off(): void
    {
        $this->brokenSmtp(['enabled' => false]);
        SiteMail::queue('order_pending', 'order:2:pending', 'a@example.com', 'Hi', 'Body');
        $this->assertSame(0, SiteMail::dispatchDue());
        $this->assertSame(0, (int) DB::table('mail_messages')->value('attempts'));
        $o = $this->order();
        SiteMail::notifyOrder(['new_status' => 'pending', 'order_id' => $o->id, 'order_created' => true], true);
        $this->assertSame(1, DB::table('mail_messages')->count());
    }

    public function test_order_mails_go_to_staff_and_to_customers_with_an_address(): void
    {
        $this->brokenSmtp(['events' => ['admin_new_order' => ['on' => true], 'order_confirmed' => ['on' => true]]]);
        $o = $this->order();
        DB::table('customers')->where('id', $o->customer_id)->update(['email' => 'rafi@example.com']);
        SiteMail::notifyOrder(['new_status' => 'pending', 'order_id' => $o->id, 'order_created' => true], true);
        SiteMail::notifyOrder(['new_status' => 'pending', 'order_id' => $o->id, 'order_created' => true], true); // again: still once
        $this->assertSame(['boss@example.com'], DB::table('mail_messages')->where('kind', 'admin_new_order')->pluck('to_email')->all());
        $this->assertStringContainsString('1001', (string) DB::table('mail_messages')->where('kind', 'admin_new_order')->value('subject'));
        $this->assertSame(0, DB::table('mail_messages')->where('kind', 'order_pending')->count()); // that mail is off

        DB::table('orders')->where('id', $o->id)->update(['status' => 'confirmed']);
        SiteMail::notifyOrder(['new_status' => 'confirmed', 'order_id' => $o->id], true);
        $this->assertSame(['rafi@example.com'], DB::table('mail_messages')->where('kind', 'order_confirmed')->pluck('to_email')->all());

        // No address on the customer: no mail.
        $o2 = $this->order(['order_number' => '1002', 'status' => 'confirmed']);
        DB::table('customers')->where('id', $o2->customer_id)->update(['email' => null]);
        SiteMail::notifyOrder(['new_status' => 'confirmed', 'order_id' => $o2->id], true);
        $this->assertSame(1, DB::table('mail_messages')->where('kind', 'order_confirmed')->count());
    }
}
