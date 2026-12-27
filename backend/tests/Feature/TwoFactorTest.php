<?php

namespace Tests\Feature;

use App\Support\Auth\Totp;
use App\Support\Auth\TwoFactor;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Two-step staff login, sign-in lock after repeated failures and the sign-in log. */
class TwoFactorTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    private function staff(string $role = 'admin', ?string $email = null): User
    {
        $id = (string) Str::uuid();
        $email ??= $role.'-'.Str::random(5).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function token(string $email, string $password = 'Secret123')
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => $password]);
    }

    private function headers(User $u): array
    {
        $this->app['auth']->forgetGuards();
        $t = $this->token($u->email)->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$t];
    }

    public function test_totp_matches_the_rfc_6238_vector(): void
    {
        // RFC 6238 appendix B, SHA-1, secret "12345678901234567890", time 59 -> 94287082 (last 6 digits 287082).
        $secret = Totp::base32('12345678901234567890');
        $this->assertSame('287082', Totp::code($secret, Totp::step(59)));
        $this->assertSame(Totp::step(59), Totp::verify($secret, '287 082', null, 59));
        $this->assertNull(Totp::verify($secret, '287082', Totp::step(59), 59), 'a used step is refused');
        $this->assertNull(Totp::verify($secret, '000000', null, 59));
    }

    public function test_without_two_step_login_nothing_changes(): void
    {
        $u = $this->staff();
        $this->token($u->email)->assertOk()->assertJsonStructure(['access_token']);
        $this->assertSame('success', DB::table('login_events')->where('user_id', $u->id)->value('outcome'));
    }

    public function test_setup_login_with_code_recovery_code_and_disable(): void
    {
        $u = $this->staff();
        $h = $this->headers($u);
        $begin = $this->postJson('/rest/v1/rpc/two_factor_begin', [], $h)->assertOk()->json();
        $this->assertStringStartsWith('otpauth://totp/', $begin['uri']);
        // Not on until a right code confirms it.
        $this->token($u->email)->assertOk();
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/two_factor_confirm', ['_code' => '000000'], $h)->assertStatus(400);
        $this->app['auth']->forgetGuards();
        $codes = $this->postJson('/rest/v1/rpc/two_factor_confirm', ['_code' => Totp::code($begin['secret'], Totp::step())], $h)->assertOk()->json('recovery_codes');
        $this->assertCount(8, $codes);
        $this->assertTrue(TwoFactor::enabled($u));

        // The password alone no longer opens a session.
        $this->token($u->email)->assertStatus(400)->assertJsonPath('error_code', 'mfa_required');
        $mfa = fn (string $code) => $this->postJson('/auth/v1/mfa-login', ['email' => $u->email, 'password' => 'Secret123', 'code' => $code]);
        $mfa('000000')->assertStatus(400)->assertJsonPath('msg', 'That code is not right');
        // The code used to confirm is not accepted again; the next step's code is.
        $mfa(Totp::code($begin['secret'], Totp::step()))->assertStatus(400);
        $mfa(Totp::code($begin['secret'], Totp::step() + 1))->assertOk()->assertJsonStructure(['access_token']);
        // A recovery code works once.
        $mfa($codes[0])->assertOk();
        $mfa($codes[0])->assertStatus(400);

        // Turning it off needs the password and a code.
        $h2 = $this->headers2($u, $codes[1]);
        $this->postJson('/rest/v1/rpc/two_factor_disable', ['_password' => 'wrong', '_code' => $codes[2]], $h2)->assertStatus(400);
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/two_factor_disable', ['_password' => 'Secret123', '_code' => $codes[2]], $h2)->assertOk();
        $this->assertFalse(TwoFactor::enabled($u));
    }

    private function headers2(User $u, string $code): array
    {
        $this->app['auth']->forgetGuards();
        $t = $this->postJson('/auth/v1/mfa-login', ['email' => $u->email, 'password' => 'Secret123', 'code' => $code])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$t];
    }

    public function test_five_failures_lock_this_sign_in_and_alert_for_staff_only(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'whatsapp_config', 'value' => json_encode(['admin_phones' => ['01711111111']]), 'updated_at' => now('UTC')]);
        $u = $this->staff('admin', 'boss@zabely.com');
        for ($i = 0; $i < 5; $i++) {
            $this->token($u->email, 'wrong')->assertStatus(400);
        }
        $this->token($u->email, 'Secret123')->assertStatus(429);
        $this->assertSame(1, DB::table('login_events')->where('outcome', 'locked')->count());
        $this->assertSame(5, DB::table('login_events')->where('outcome', 'bad_password')->count());
        $this->assertSame(1, DB::table('whatsapp_messages')->where('kind', 'security')->count());

        // A customer (no role) who fails gets the lock too, but no admin alert is queued for them.
        $cid = (string) Str::uuid();
        DB::table('users')->insert(['id' => $cid, 'email' => 'cust@zabely.com', 'password' => bcrypt('Secret123')]);
        DB::table('whatsapp_messages')->delete();
        Cache::flush();
        for ($i = 0; $i < 5; $i++) {
            $this->token('cust@zabely.com', 'wrong');
        }
        $this->assertSame(0, DB::table('whatsapp_messages')->where('kind', 'security')->count());
    }

    public function test_only_admins_see_the_overview_and_reset_two_step_login(): void
    {
        $admin = $this->staff('admin');
        $agent = $this->staff('staff');
        $agentHeaders = $this->headers($agent);
        TwoFactor::begin($agent, 'x');
        $code = TwoFactor::confirm($agent, Totp::code($this->secretOf($agent), Totp::step()));
        $this->assertCount(8, $code);

        $this->postJson('/rest/v1/rpc/admin_security_overview', [], $agentHeaders)->assertStatus(403);
        $ah = $this->headers($admin);
        $res = $this->postJson('/rest/v1/rpc/admin_security_overview', [], $ah)->assertOk()->json();
        $this->assertTrue(collect($res['staff'])->firstWhere('id', $agent->id)['two_factor']);
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/admin_two_factor_reset', ['_user_id' => $agent->id], $ah)->assertOk();
        $this->assertFalse(TwoFactor::enabled($agent));
    }

    private function secretOf(User $u): string
    {
        return \Illuminate\Support\Facades\Crypt::decryptString(DB::table('user_totp')->where('user_id', $u->id)->value('secret_enc'));
    }
}
