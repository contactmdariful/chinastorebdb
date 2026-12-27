<?php

namespace Tests\Feature;

use App\Support\Backup\Backup;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * A backup must be restorable. This test makes a real backup, damages the data, restores it and compares.
 * It does not use RefreshDatabase (a restore drops and recreates tables, which cannot sit inside a test
 * transaction), so it builds a fresh schema before and after itself.
 */
class BackupRestoreTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('migrate:fresh')->assertSuccessful();
    }

    protected function tearDown(): void
    {
        foreach (glob(Backup::dir().'/{db-*,uploads-*}', GLOB_BRACE) ?: [] as $f) {
            @unlink($f);
        }
        $this->artisan('migrate:fresh');
        parent::tearDown();
    }

    public function test_backup_restores_the_same_data_including_generated_columns_and_odd_text(): void
    {
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => "Rafi 'Ahmed' \"Q\"", 'phone' => '8801712345678']);
        $odd = "বাংলা ✓ line1\nline2 \\ back'slash \"quote\" 100% _x_";
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'backup_probe', 'value' => json_encode(['t' => $odd]), 'updated_at' => now('UTC')]);
        $mk = fn (string $status, ?string $num) => DB::table('orders')->insert(['id' => (string) Str::uuid(), 'customer_id' => $cust, 'order_number' => $num, 'status' => $status,
            'customer_name' => 'Rafi', 'customer_phone' => '8801712345678', 'customer_address' => $odd, 'subtotal' => 900.5, 'shipping_cost' => 60, 'total' => 960.5,
            'created_at' => '2026-12-01 10:00:00.123456']);
        $mk('pending', '5001');
        $mk('abandoned', null);
        $before = [
            'orders' => DB::table('orders')->orderBy('id')->get(['id', 'status', 'total', 'customer_address', 'created_at'])->all(),
            'phone_key' => DB::table('orders')->where('status', 'abandoned')->value('abandoned_phone_key'),
            'customers' => DB::table('customers')->count(),
        ];

        $r = Backup::run('manual');
        $this->assertTrue($r['ok'], json_encode($r));
        $this->assertGreaterThan(0, $r['rows']);
        $file = Backup::path($r['file']);
        $this->assertNotNull($file);
        $this->assertTrue(Backup::verify($file)['ok']);
        $this->assertSame($r['file'], Backup::files()[0]['name']);

        // Damage the data, then restore.
        DB::table('orders')->delete();
        DB::table('customers')->delete();
        DB::table('site_settings')->where('key', 'backup_probe')->delete();
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'junk', 'value' => '{}', 'updated_at' => now('UTC')]);

        $res = Backup::restore($file);
        $this->assertTrue($res['ok']);

        $this->assertEquals($before['orders'], DB::table('orders')->orderBy('id')->get(['id', 'status', 'total', 'customer_address', 'created_at'])->all());
        $this->assertSame($before['customers'], DB::table('customers')->count());
        $this->assertSame($odd, json_decode(DB::table('site_settings')->where('key', 'backup_probe')->value('value'), true)['t']);
        $this->assertFalse(DB::table('site_settings')->where('key', 'junk')->exists(), 'data newer than the backup is gone after a restore');
        $this->assertSame($before['phone_key'], DB::table('orders')->where('status', 'abandoned')->value('abandoned_phone_key'));
        // The connection is back to normal: a second backup of the restored data still passes.
        $this->assertTrue(Backup::run('manual')['ok']);
    }

    public function test_a_cut_short_or_changed_file_does_not_pass_the_check(): void
    {
        $r = Backup::run('manual');
        $file = Backup::path($r['file']);
        $raw = file_get_contents($file);
        $cut = Backup::dir().'/db-manual-20260101-000000.sql.gz';
        file_put_contents($cut, substr($raw, 0, (int) (strlen($raw) / 2)));
        $this->assertFalse(Backup::verify($cut)['ok']);
        $this->expectException(\RuntimeException::class);
        Backup::restore($cut);
    }
}
