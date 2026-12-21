<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /auth/v1/recover + /auth/v1/verify (admin "Forgot password") and the daily low-stock alert schedule. */
class RecoveryAndScheduleTest extends TestCase
{
    use RefreshDatabase;

    private array $mails = [];

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        config(['mail.default' => 'array', 'app.url' => 'https://chinastorebdb.com']);
        Event::listen(MessageSent::class, fn (MessageSent $e) => $this->mails[] = $e->message);
        DB::table('users')->insert(['id' => (string) Str::uuid(), 'email' => 'owner@chinastorebdb.com', 'password' => bcrypt('OldPass123')]);
    }

    private function linkFromMail(): string
    {
        preg_match('#https://chinastorebdb\.com/auth/v1/verify\?\S+#', $this->mails[count($this->mails) - 1]->getTextBody(), $m);

        return $m[0];
    }

    public function test_reset_link_signs_in_once_and_the_new_password_works(): void
    {
        $this->postJson('/auth/v1/recover?redirect_to='.urlencode('https://chinastorebdb.com/admin/reset-password'), ['email' => 'nobody@chinastorebdb.com'])
            ->assertOk()->assertExactJson([]);
        $this->assertCount(0, $this->mails); // unknown address: same answer, no mail

        $this->postJson('/auth/v1/recover?redirect_to='.urlencode('https://chinastorebdb.com/admin/reset-password'), ['email' => ' Owner@chinastorebdb.com '])->assertOk();
        $this->assertCount(1, $this->mails);
        $this->assertSame('owner@chinastorebdb.com', $this->mails[0]->getTo()[0]->getAddress());
        $this->postJson('/auth/v1/recover', ['email' => 'owner@chinastorebdb.com'])->assertStatus(429);

        $link = $this->linkFromMail();
        $r = $this->get(str_replace('https://chinastorebdb.com', '', $link))->assertStatus(303);
        $location = $r->headers->get('Location');
        $this->assertStringStartsWith('https://chinastorebdb.com/admin/reset-password#access_token=', $location);
        parse_str(parse_url($location, PHP_URL_FRAGMENT), $hash);
        $this->assertSame(['bearer', 'recovery'], [$hash['token_type'], $hash['type']]);
        $this->assertNotEmpty($hash['refresh_token']);

        // The page then calls supabase.auth.updateUser({ password }).
        $this->putJson('/auth/v1/user', ['password' => 'NewPass456'], ['Authorization' => 'Bearer '.$hash['access_token']])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->postJson('/auth/v1/token?grant_type=password', ['email' => 'owner@chinastorebdb.com', 'password' => 'NewPass456'])->assertOk();

        $again = $this->get(str_replace('https://chinastorebdb.com', '', $link))->assertStatus(303)->headers->get('Location');
        $this->assertStringContainsString('#error=access_denied&error_code=otp_expired', $again); // single use
    }

    public function test_expired_link_and_foreign_redirect(): void
    {
        $this->postJson('/auth/v1/recover?redirect_to='.urlencode('https://evil.example/steal'), ['email' => 'owner@chinastorebdb.com'])->assertOk();
        $link = $this->linkFromMail();
        $this->assertStringContainsString('redirect_to='.urlencode('https://chinastorebdb.com/'), $link); // never to another site
        DB::table('password_reset_tokens')->update(['created_at' => now('UTC')->subMinutes(61)]);
        $this->assertStringStartsWith('https://chinastorebdb.com/#error=access_denied',
            $this->get(str_replace('https://chinastorebdb.com', '', $link))->headers->get('Location'));
        $this->postJson('/auth/v1/recover', ['email' => 'not-an-email'])->assertStatus(400);
    }

    public function test_daily_low_stock_alert_runs_once_after_its_time(): void
    {
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        Http::fake(['bulksmsbd.net/*' => Http::response(['response_code' => 202])]);
        foreach ([['sms_config', ['api_key' => 'K', 'sender_id' => 'S', 'is_enabled' => true]],
            ['inventory_alerts', ['is_enabled' => true, 'scheduled_enabled' => true, 'scheduled_time' => '09:30', 'admin_phone' => '01711111111',
                'low_stock_threshold' => 5, 'critical_stock_threshold' => 1, 'notify_on_critical' => true, 'notify_on_low' => true]]] as [$k, $v]) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => $k, 'value' => json_encode($v)]);
        }
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 500]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $p, 'stock' => 0]);

        Carbon::setTestNow(Carbon::parse('2026-12-01 09:29', 'Asia/Dhaka'));
        $this->artisan('zabely:low-stock-alert')->assertSuccessful();
        Http::assertNothingSent();
        Carbon::setTestNow(Carbon::parse('2026-12-01 10:05', 'Asia/Dhaka')); // cron missed 09:30: still sent today
        $this->artisan('zabely:low-stock-alert')->assertSuccessful();
        $this->artisan('zabely:low-stock-alert')->assertSuccessful();
        Http::assertSentCount(1);
        Carbon::setTestNow(Carbon::parse('2026-12-02 09:31', 'Asia/Dhaka'));
        $this->artisan('zabely:low-stock-alert')->assertSuccessful();
        Http::assertSentCount(2);
        Carbon::setTestNow();
    }
}
