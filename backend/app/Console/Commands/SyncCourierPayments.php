<?php

namespace App\Console\Commands;

use App\Support\Courier\SteadfastPayments;
use Illuminate\Console\Command;

/** Hourly: new Steadfast payouts → real delivery charge, COD fee and cash on each order. */
class SyncCourierPayments extends Command
{
    protected $signature = 'zabely:sync-courier-payments {--full : Re-read every payout, not only new ones} {--summary : Also print where delivered/returned orders get their courier charge}';

    protected $description = 'Read Steadfast payouts and store the real courier charges on orders';

    public function handle(): int
    {
        $this->line(json_encode(SteadfastPayments::sync((bool) $this->option('full'))));
        if ($this->option('summary')) {
            $this->line(json_encode([
                'payouts' => \Illuminate\Support\Facades\DB::table('courier_payments')->count(),
                'charge_source' => \Illuminate\Support\Facades\DB::table('orders')->where('is_deleted', false)
                    ->whereIn('status', ['delivered', 'partial_delivered', 'returned'])
                    ->selectRaw("coalesce(courier_charge_source, 'estimate') s, count(*) n")->groupBy('s')->pluck('n', 's'),
            ]));
        }

        return self::SUCCESS;
    }
}
