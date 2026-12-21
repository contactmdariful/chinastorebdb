<?php

namespace App\Console\Commands;

use App\Support\Courier\CourierSync;
use Illuminate\Console\Command;

/** Every 30 minutes (was the pg_cron job sync-courier-status-30min). */
class SyncCourierStatus extends Command
{
    protected $signature = 'zabely:sync-courier-status';

    protected $description = 'Re-read shipped parcels from the couriers and apply status changes and returns';

    public function handle(): int
    {
        $s = CourierSync::run();
        $this->line(json_encode(['checked' => $s['checked'], 'updated' => $s['updated'], 'errors' => count($s['errors']),
            'stopped' => $s['stopped'] ?? null, 'returns' => $s['returns']]));

        return self::SUCCESS;
    }
}
