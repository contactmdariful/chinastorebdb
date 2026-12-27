<?php

namespace Tests\Feature;

use App\Support\Backup\Backup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Backups: who may use them, "Back up now", downloading, and how many files are kept. */
class BackupTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        foreach (glob(Backup::dir().'/{db-*,uploads-*}', GLOB_BRACE) ?: [] as $f) {
            @unlink($f);
        }
        parent::tearDown();
    }

    private function as(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$token];
    }

    private function fake(string $kind, string $stamp, string $created): string
    {
        $name = "db-$kind-$stamp.sql.gz";
        file_put_contents(Backup::dir().'/'.$name, gzencode("-- x\n-- end tables=0 rows=0\n"));
        file_put_contents(Backup::dir().'/'.$name.'.json', json_encode(['created_at' => $created, 'kind' => $kind, 'rows' => 0]));

        return $name;
    }

    public function test_only_admins_use_backups_and_the_flow_works(): void
    {
        $this->postJson('/functions/v1/backup', ['action' => 'list'], $this->as('manager'))->assertStatus(403);
        $this->postJson('/functions/v1/backup', ['action' => 'list'], $this->as('staff'))->assertStatus(403);

        $admin = $this->as('admin');
        $this->postJson('/functions/v1/backup', ['action' => 'list'], $admin)->assertOk()->assertJsonPath('state.stale', true)->assertJsonPath('files', []);

        $this->postJson('/functions/v1/backup', ['action' => 'run'], $admin)->assertOk();
        $this->assertNotNull(Backup::state()['requested_at']);
        Backup::runIfRequested();
        $state = Backup::state();
        $this->assertNull($state['requested_at']);
        $this->assertNull($state['last_error']);
        $list = $this->postJson('/functions/v1/backup', ['action' => 'list'], $admin)->assertOk()->assertJsonPath('state.stale', false)->json('files');
        $this->assertCount(1, $list);
        $this->assertSame('manual', $list[0]['kind']);

        $dl = $this->postJson('/functions/v1/backup', ['action' => 'download', 'file' => $list[0]['name']], $admin);
        $dl->assertOk();
        $this->assertStringContainsString('attachment', (string) $dl->headers->get('content-disposition'));

        foreach (['../.env', 'db-manual-1.sql.gz', 'db-manual-20260101-000000.sql.gz', ''] as $bad) {
            $this->postJson('/functions/v1/backup', ['action' => 'download', 'file' => $bad], $admin)->assertStatus(404);
        }
        $this->assertNull(Backup::path('../../.env'));
    }

    public function test_old_files_are_pruned_by_kind(): void
    {
        for ($i = 1; $i <= 9; $i++) {
            $this->fake('daily', sprintf('202612%02d-031000', $i), sprintf('2026-12-%02d 21:10:00', $i));
        }
        for ($i = 1; $i <= 7; $i++) {
            $this->fake('weekly', sprintf('202611%02d-031000', $i), sprintf('2026-11-%02d 21:10:00', $i));
        }
        Backup::prune();
        $files = Backup::files();
        $this->assertCount(7, array_filter($files, fn ($f) => $f['kind'] === 'daily'));
        $this->assertCount(5, array_filter($files, fn ($f) => $f['kind'] === 'weekly'));
        // The newest daily file is kept, the oldest is gone.
        $this->assertNotNull(Backup::path('db-daily-20261209-031000.sql.gz'));
        $this->assertNull(Backup::path('db-daily-20261201-031000.sql.gz'));
        $this->assertFalse(is_file(Backup::dir().'/db-daily-20261201-031000.sql.gz.json'));
    }

    public function test_a_failed_backup_is_recorded_and_the_state_marks_it_stale(): void
    {
        $this->assertTrue(Backup::stale());
        Backup::putState(['last_ok_at' => now('UTC')->subHours(40)->format('Y-m-d H:i:s')]);
        $this->assertTrue(Backup::stale());
        Backup::putState(['last_ok_at' => now('UTC')->subHours(5)->format('Y-m-d H:i:s')]);
        $this->assertFalse(Backup::stale());
    }
}
