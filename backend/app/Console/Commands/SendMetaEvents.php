<?php

namespace App\Console\Commands;

use App\Support\Meta\MetaCapi;
use Illuminate\Console\Command;

/** Sends queued browser Meta events in batches (scheduled every minute; stops after ~50 s). */
class SendMetaEvents extends Command
{
    protected $signature = 'zabely:send-meta-events';

    protected $description = 'Send queued Meta Conversions API browser events in batches';

    public function handle(): int
    {
        $until = microtime(true) + 50;
        $sent = $dropped = 0;
        do {
            [$s, $d] = MetaCapi::flushQueue();
            $sent += $s;
            $dropped += $d;
        } while (($s > 0 || $d > 0) && microtime(true) < $until);
        if ($sent || $dropped) {
            $this->line("sent $sent, dropped $dropped");
        }

        return self::SUCCESS;
    }
}
