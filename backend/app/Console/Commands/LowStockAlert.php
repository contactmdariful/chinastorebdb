<?php

namespace App\Console\Commands;

use App\Functions\LowStockNotification;
use App\Support\Sms\OrderNotifier;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

/**
 * Daily low-stock SMS at the time chosen in Settings → Inventory alerts (scheduled_time, Bangladesh time).
 * Runs every minute and sends once per day as soon as that time has come. On Supabase this needed a
 * pg_cron job pasted in by hand (the copied SQL pointed at another project), so it never ran.
 */
class LowStockAlert extends Command
{
    protected $signature = 'zabely:low-stock-alert';

    protected $description = 'Send the daily low-stock SMS when its scheduled time has come';

    public function handle(): int
    {
        $cfg = OrderNotifier::setting('inventory_alerts');
        if (! $cfg || empty($cfg['is_enabled']) || empty($cfg['scheduled_enabled'])) {
            return self::SUCCESS;
        }
        $time = is_string($cfg['scheduled_time'] ?? null) && preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', $cfg['scheduled_time']) ? $cfg['scheduled_time'] : '09:00';
        $now = now('Asia/Dhaka');
        [$h, $m] = array_map('intval', explode(':', $time));
        if ($now->hour * 60 + $now->minute < $h * 60 + $m) {
            return self::SUCCESS;
        }
        // Once per Bangladesh day (also when the cron missed the exact minute).
        if (! Cache::add('low-stock-alert:'.$now->toDateString(), true, now()->addDays(2))) {
            return self::SUCCESS;
        }
        [$status, $out] = LowStockNotification::run();
        $this->line(json_encode(['status' => $status] + $out));

        return self::SUCCESS;
    }
}
