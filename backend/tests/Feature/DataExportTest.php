<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Customer-data downloads need the data.export permission and leave a log line. */
class DataExportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
    }

    private function login(string $role, array $extraPerms = []): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        foreach ($extraPerms as $p) {
            DB::table('user_permissions')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'permission_key' => $p, 'override_type' => 'grant']);
        }
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['apikey' => 'pk', 'Authorization' => 'Bearer '.$token];
    }

    private function exportLog(array $h, string $kind = 'customers', int $rows = 12)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/rest/v1/rpc/log_data_export', ['_kind' => $kind, '_rows' => $rows], $h);
    }

    public function test_admin_and_manager_may_download_and_it_is_logged(): void
    {
        $h = $this->login('admin');
        $this->exportLog($h, 'customers', 12)->assertOk();
        $this->exportLog($this->login('manager'), 'sales-report', 3)->assertOk();
        $this->assertSame(2, DB::table('activity_logs')->where('action', 'data_export')->count());
        $row = DB::table('activity_logs')->where('entity_id', 'customers')->first();
        $this->assertSame(['kind' => 'customers', 'rows' => 12], json_decode($row->details, true));
        $this->assertNotNull($row->user_id);
    }

    public function test_plain_staff_cannot_unless_given_the_permission(): void
    {
        $this->exportLog($this->login('staff'))->assertStatus(403);
        $this->assertSame(0, DB::table('activity_logs')->where('action', 'data_export')->count());
        $this->exportLog($this->login('staff', ['data.export']))->assertOk();
        $this->assertSame(1, DB::table('activity_logs')->where('action', 'data_export')->count());
    }

    public function test_anonymous_and_bad_kinds_are_refused(): void
    {
        $this->app['auth']->forgetGuards();
        $this->postJson('/rest/v1/rpc/log_data_export', ['_kind' => 'customers', '_rows' => 1], ['apikey' => 'pk'])->assertStatus(401);
        $this->exportLog($this->login('admin'), 'bad kind!')->assertStatus(400);
        $this->assertSame(0, DB::table('activity_logs')->where('action', 'data_export')->count());
    }

    public function test_the_permission_is_seeded_for_admin_and_manager_only(): void
    {
        $this->assertTrue(DB::table('permissions')->where('key', 'data.export')->exists());
        $roles = DB::table('role_permissions')->where('permission_key', 'data.export')->pluck('role')->sort()->values()->all();
        $this->assertSame(['admin', 'manager'], $roles);
    }
}
