<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Read-only: everything the server did for one order (row, items, stock, SMS, Meta, events). */
class AuditOrder extends Command
{
    protected $signature = 'zabely:audit-order {number}';

    protected $description = 'Show what happened for one order';

    public function handle(): int
    {
        $o = DB::table('orders')->where('order_number', $this->argument('number'))->first();
        if (! $o) {
            $this->line('ORDER not found');

            return self::FAILURE;
        }
        $this->line("ORDER #{$o->order_number} status={$o->status} total={$o->total} shipping={$o->shipping_cost} phone={$o->customer_phone} created={$o->created_at} ip={$o->ip_address}");
        foreach (DB::table('order_items')->where('order_id', $o->id)->get() as $i) {
            $this->line("ITEM {$i->product_name} x{$i->quantity} @ {$i->product_price} = {$i->total}");
        }
        foreach (DB::table('order_sms_jobs')->where('order_id', $o->id)->get() as $j) {
            $this->line("SMS JOB {$j->order_status} state={$j->state} attempts={$j->attempts} error=".($j->last_error ?? '-'));
        }
        foreach (DB::table('sms_logs')->where('order_id', $o->id)->get() as $l) {
            $this->line("SMS LOG status={$l->status} phone={$l->phone} at={$l->created_at} msg=".mb_substr((string) $l->message, 0, 80));
        }
        foreach (DB::table('meta_event_log')->where('order_id', $o->id)->get() as $m) {
            $this->line('META '.json_encode((array) $m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
        foreach (DB::table('meta_outbox')->where('order_id', $o->id)->get() as $m) {
            $this->line("META OUTBOX {$m->event_name} state={$m->state}");
        }
        foreach (DB::table('order_events')->where('order_id', $o->id)->orderBy('created_at')->get() as $e) {
            $this->line('EVENT '.json_encode((array) $e, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
        $this->line('META QUEUE waiting: '.DB::table('meta_event_queue')->count());

        return self::SUCCESS;
    }
}
