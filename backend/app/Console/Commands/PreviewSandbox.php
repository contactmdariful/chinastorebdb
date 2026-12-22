<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * For copies of the live data only (the CI preview, or the data sent to a test site): cuts every outside
 * connection so nothing real is sent (no SMS, Meta, courier, bdcourier or payment calls), and — when an
 * email and password are given — adds a temporary super admin to sign in with. Refuses to run unless PREVIEW_SANDBOX=1 and the site address is not the live shop's.
 */
class PreviewSandbox extends Command
{
    protected $signature = 'zabely:preview-sandbox {email?} {password?}';

    protected $description = 'CI preview only: disable outside services in this copy and add a temporary admin';

    public function handle(): int
    {
        // A test site runs as 'production' too, so the live shop is told apart by its address.
        $isLiveShop = parse_url((string) config('app.url'), PHP_URL_HOST) === 'chinastorebdb.com';
        if (env('PREVIEW_SANDBOX') !== '1' || $isLiveShop) {
            $this->error('Refusing: only for copies (PREVIEW_SANDBOX=1, never the live shop).');

            return self::FAILURE;
        }
        $patch = function (string $key, array $set) {
            $row = DB::table('site_settings')->where('key', $key)->first();
            if ($row) {
                $v = json_decode((string) $row->value, true);
                DB::table('site_settings')->where('key', $key)->update(['value' => json_encode(array_merge(is_array($v) ? $v : [], $set))]);
            }
        };
        $patch('sms_config', ['is_enabled' => false, 'api_key' => '', 'sender_id' => '']);
        $patch('admin_notification_config', ['is_enabled' => false]);
        $patch('inventory_alerts', ['is_enabled' => false, 'scheduled_enabled' => false]);
        $patch('meta_tracking_config', ['server_capi_enabled' => false, 'pixel_id' => '', 'dataset_id' => '']);
        $patch('fraud_check_config', ['bdcourier_api_key' => '', 'bdcourier_enabled' => false]);
        $patch('payment_gateway', ['is_enabled' => false, 'uddoktapay_api_key' => '']);
        DB::table('site_settings')->whereIn('key', ['meta_tracking_secrets', 'payment_gateway_secrets'])->delete();
        DB::table('couriers')->update(['api_key' => null, 'api_secret' => null, 'settings' => null]);

        if (! $this->argument('email') || ! $this->argument('password')) {
            $this->info('Sandbox ready: outside services disabled (no temporary admin).');

            return self::SUCCESS;
        }
        $u = User::whereRaw('lower(email) = ?', [strtolower($this->argument('email'))])->first() ?? new User;
        $u->forceFill(['email' => strtolower($this->argument('email')), 'password' => Hash::make($this->argument('password')), 'email_verified_at' => now()])->save();
        DB::table('user_roles')->where('user_id', $u->id)->delete();
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->info('Preview sandbox ready: outside services disabled, temporary super admin added.');

        return self::SUCCESS;
    }
}
