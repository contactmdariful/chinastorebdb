<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Auth\GoTrue;
use App\Support\Auth\Jwt;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\TestCase;

/** supabase-js auth flows against the Laravel GoTrue-compatible endpoints. */
class GoTrueTest extends TestCase
{
    use RefreshDatabase;

    private function supabaseUser(string $email = 'admin@chinastorebdb.com', string $password = 'Secret123'): User
    {
        $hash = '$2a$'.substr(password_hash($password, PASSWORD_BCRYPT, ['cost' => 4]), 4);
        $id = (string) Str::uuid();
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => $hash,
            'user_metadata' => json_encode(['full_name' => 'Admin'])]);

        return User::findOrFail($id);
    }

    private function signIn(string $email = 'admin@chinastorebdb.com', string $password = 'Secret123')
    {
        return $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => $password]);
    }

    private function as(string $token): array
    {
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$token];
    }

    public function test_sign_in_returns_a_supabase_session_with_a_decodable_jwt(): void
    {
        $u = $this->supabaseUser();
        $res = $this->signIn('Admin@chinastorebdb.com')->assertOk()
            ->assertJsonStructure(['access_token', 'token_type', 'expires_in', 'expires_at', 'refresh_token',
                'user' => ['id', 'aud', 'role', 'email', 'app_metadata', 'user_metadata', 'created_at']])
            ->assertJsonPath('token_type', 'bearer')
            ->assertJsonPath('user.id', $u->id)
            ->assertJsonPath('user.user_metadata.full_name', 'Admin');

        $claims = Jwt::decode($res->json('access_token'), GoTrue::secret());
        $this->assertSame($u->id, $claims['sub']);
        $this->assertSame('authenticated', $claims['role']);
        $this->assertSame('admin@chinastorebdb.com', $claims['email']);
        $this->assertNotEmpty($claims['session_id']);

        // the imported $2a$ hash was upgraded
        $this->assertStringStartsWith('$2y$', DB::table('users')->where('id', $u->id)->value('password'));
    }

    public function test_wrong_credentials_use_the_gotrue_error_shape(): void
    {
        $this->supabaseUser();
        $this->signIn('admin@chinastorebdb.com', 'nope')->assertStatus(400)
            ->assertExactJson(['code' => 400, 'error_code' => 'invalid_credentials', 'msg' => 'Invalid login credentials']);
        $this->signIn('ghost@chinastorebdb.com', 'nope')->assertStatus(400)->assertJsonPath('error_code', 'invalid_credentials');
    }

    public function test_banned_and_rate_limited(): void
    {
        $u = $this->supabaseUser();
        for ($i = 0; $i < 8; $i++) {
            $this->signIn('admin@chinastorebdb.com', 'bad');
        }
        $this->signIn()->assertStatus(429);

        $v = $this->supabaseUser('banned@chinastorebdb.com');
        DB::table('users')->where('id', $v->id)->update(['banned_until' => now()->addYear()]);
        $this->signIn('banned@chinastorebdb.com')->assertStatus(400);
    }

    public function test_get_user_and_anon(): void
    {
        $this->supabaseUser();
        $token = $this->signIn()->json('access_token');
        $this->getJson('/auth/v1/user', $this->as($token))->assertOk()->assertJsonPath('email', 'admin@chinastorebdb.com');
        $this->getJson('/auth/v1/user', $this->as('sb_publishable_xxx'))->assertStatus(403);
        $this->getJson('/auth/v1/user', $this->as('a.b.c'))->assertStatus(403);
    }

    public function test_tampered_or_expired_tokens_are_anon(): void
    {
        $u = $this->supabaseUser();
        $token = $this->signIn()->json('access_token');
        [$h, $b, $s] = explode('.', $token);
        $payload = json_decode(base64_decode(strtr($b, '-_', '+/')), true);
        $payload['sub'] = (string) Str::uuid();
        $forged = $h.'.'.rtrim(strtr(base64_encode(json_encode($payload)), '+/', '-_'), '=').'.'.$s;
        $this->getJson('/auth/v1/user', $this->as($forged))->assertStatus(403);

        $none = rtrim(strtr(base64_encode('{"alg":"none","typ":"JWT"}'), '+/', '-_'), '=').'.'.$b.'.';
        $this->getJson('/auth/v1/user', $this->as($none))->assertStatus(403);

        $expired = Jwt::encode(['sub' => $u->id, 'role' => 'authenticated', 'exp' => time() - 5], GoTrue::secret());
        $this->getJson('/auth/v1/user', $this->as($expired))->assertStatus(403);
    }

    public function test_refresh_rotates_and_replay_revokes_the_session(): void
    {
        $this->supabaseUser();
        $first = $this->signIn()->json();
        $second = $this->postJson('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $first['refresh_token']])->assertOk()->json();
        $this->assertNotSame($first['refresh_token'], $second['refresh_token']);

        // Replay of the old token after the grace window ends the session (stolen-token protection).
        DB::table('auth_refresh_tokens')->where('token_hash', hash('sha256', $first['refresh_token']))
            ->update(['revoked_at' => now('UTC')->subMinute()]);
        $this->postJson('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $first['refresh_token']])
            ->assertStatus(400)->assertJsonPath('error_code', 'refresh_token_not_found');
        $this->getJson('/auth/v1/user', $this->as($second['access_token']))->assertStatus(403);
        $this->postJson('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $second['refresh_token']])->assertStatus(400);
    }

    public function test_two_tabs_refreshing_together_both_succeed(): void
    {
        $this->supabaseUser();
        $first = $this->signIn()->json();
        $this->postJson('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $first['refresh_token']])->assertOk();
        $this->postJson('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $first['refresh_token']])->assertOk();
    }

    public function test_logout_ends_only_this_session(): void
    {
        $this->supabaseUser();
        $phone = $this->signIn()->json('access_token');
        $laptop = $this->signIn()->json('access_token');
        $this->postJson('/auth/v1/logout?scope=local', [], $this->as($laptop))->assertNoContent();
        $this->getJson('/auth/v1/user', $this->as($laptop))->assertStatus(403);
        $this->getJson('/auth/v1/user', $this->as($phone))->assertOk();
    }

    public function test_password_change_signs_out_other_devices(): void
    {
        $this->supabaseUser();
        $phone = $this->signIn()->json('access_token');
        $laptop = $this->signIn()->json('access_token');
        $this->putJson('/auth/v1/user', ['password' => 'NewSecret456'], $this->as($laptop))->assertOk();
        $this->getJson('/auth/v1/user', $this->as($phone))->assertStatus(403);
        $this->getJson('/auth/v1/user', $this->as($laptop))->assertOk();
        $this->signIn('admin@chinastorebdb.com', 'NewSecret456')->assertOk();
        $this->putJson('/auth/v1/user', ['password' => '123'], $this->as($laptop))->assertStatus(422);
    }

    public function test_roles_permissions_and_staff_gate(): void
    {
        foreach (['orders.view', 'orders.edit', 'reports.view'] as $p) {
            DB::table('permissions')->insert(['id' => (string) Str::uuid(), 'key' => $p]);
        }
        $u = $this->supabaseUser();
        DB::table('role_permissions')->insert(['id' => (string) Str::uuid(), 'role' => 'staff', 'permission_key' => 'orders.view']);
        DB::table('role_permissions')->insert(['id' => (string) Str::uuid(), 'role' => 'staff', 'permission_key' => 'orders.edit']);
        DB::table('user_permissions')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'permission_key' => 'reports.view', 'override_type' => 'grant']);
        DB::table('user_permissions')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'permission' => 'orders.edit', 'override_type' => 'revoke']);

        Route::middleware('staff')->get('/test-only/staff', fn () => ['ok' => true]);
        Route::middleware('permission:orders.edit')->get('/test-only/perm', fn () => ['ok' => true]);
        $token = $this->signIn()->json('access_token');

        $this->getJson('/test-only/staff', $this->as($token))->assertStatus(403);   // no role yet = customer
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => 'staff']);
        $this->getJson('/test-only/staff', $this->as($token))->assertOk();
        $this->getJson('/test-only/perm', $this->as($token))->assertStatus(403);    // revoked
        $this->assertSame(['landing.view', 'orders.view', 'reports.view'], User::find($u->id)->access()->permissions);

        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->getJson('/test-only/perm', $this->as($token))->assertOk();
        $this->assertSame(['data.export', 'landing.manage', 'landing.view', 'orders.edit', 'orders.view', 'reports.view'], User::find($u->id)->access()->permissions);
    }
}
