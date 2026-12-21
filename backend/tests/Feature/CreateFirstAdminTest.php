<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CreateFirstAdminTest extends TestCase
{
    use RefreshDatabase;

    private function run_(string $email, string $password): int
    {
        putenv("BOOTSTRAP_ADMIN_EMAIL={$email}");
        putenv("BOOTSTRAP_ADMIN_PASSWORD={$password}");
        $_ENV['BOOTSTRAP_ADMIN_EMAIL'] = $email;
        $_ENV['BOOTSTRAP_ADMIN_PASSWORD'] = $password;

        return $this->artisan('site:create-admin')->run();
    }

    protected function tearDown(): void
    {
        putenv('BOOTSTRAP_ADMIN_EMAIL');
        putenv('BOOTSTRAP_ADMIN_PASSWORD');
        unset($_ENV['BOOTSTRAP_ADMIN_EMAIL'], $_ENV['BOOTSTRAP_ADMIN_PASSWORD']);
        parent::tearDown();
    }

    public function test_creates_a_super_admin_who_can_sign_in_and_only_once(): void
    {
        $this->assertSame(0, $this->run_('Owner@Example.com', 'a-long-password-1'));
        $this->assertSame(1, DB::table('user_roles')->where('role', 'super_admin')->count());
        $this->postJson('/auth/v1/token?grant_type=password', ['email' => 'owner@example.com', 'password' => 'a-long-password-1'])
            ->assertOk()->assertJsonStructure(['access_token']);

        // a second run (every deploy) changes nothing
        $this->assertSame(0, $this->run_('other@example.com', 'another-long-password'));
        $this->assertSame(1, DB::table('users')->count());
    }

    public function test_refuses_a_short_password(): void
    {
        $this->assertSame(1, $this->run_('owner@example.com', 'short'));
        $this->assertSame(0, DB::table('users')->count());
    }
}
