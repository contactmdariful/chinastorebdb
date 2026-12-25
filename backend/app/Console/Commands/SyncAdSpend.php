<?php

namespace App\Console\Commands;

use App\Support\Marketing\AdSpend;
use Illuminate\Console\Command;

/** Refreshes the last 3 days of Meta ad spend (spend for a day keeps changing for a while). Does nothing until set up. */
class SyncAdSpend extends Command
{
    protected $signature = 'zabely:sync-ad-spend {--days=3}';

    protected $description = 'Read Meta ad spend per ad per day (read-only token)';

    public function handle(): int
    {
        if (! AdSpend::token() || ! AdSpend::account()) {
            return self::SUCCESS;
        }
        $r = AdSpend::sync((int) $this->option('days'));
        $this->line($r['ok'] ? "synced {$r['rows']} rows" : "failed: {$r['error']}");

        return self::SUCCESS;
    }
}
