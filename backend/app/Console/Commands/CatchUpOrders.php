<?php

namespace App\Console\Commands;

use App\Support\Import\ValueConverter;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * After the switch-over, some visitors still have the old site open (or an old DNS answer) and
 * their orders land in Supabase. This copies every Supabase order created after --since that this
 * site does not have yet, with its items and records, the customer if new, and takes the stock off
 * like place-order does. Read-only on Supabase. Raw inserts: no SMS jobs, Meta events or other
 * triggers run here — the old site already sent those for its own orders.
 */
class CatchUpOrders extends Command
{
    protected $signature = 'zabely:catch-up-orders {--since= : UTC time of the final data copy (default CATCHUP_SINCE)}';

    protected $description = 'Copy orders placed on the old Supabase site after the switch-over';

    /** Rows that belong to an order and are copied with it (never SMS jobs or the Meta outbox: those would send again). */
    private const CHILDREN = ['order_items', 'order_events', 'payments', 'order_advance_payments', 'fb_purchase_events', 'meta_event_log'];

    public function handle(): int
    {
        $since = $this->option('since') ?: config('services.catchup_since');
        if (! $since) {
            $this->line('No catch-up time set.');

            return self::SUCCESS;
        }
        $since = (new \DateTimeImmutable($since))->setTimezone(new \DateTimeZone('UTC'))->modify('-10 minutes')->format('Y-m-d H:i:s');
        $src = DB::connection('supabase');
        $conv = new ValueConverter((string) config('services.supabase_url') ?? '', (string) config('app.url'));

        $candidates = $src->table('orders')->where('created_at', '>=', $since)->orderBy('created_at')->pluck('id')->all();
        $have = $candidates ? DB::table('orders')->whereIn('id', $candidates)->pluck('id')->all() : [];
        $new = array_values(array_diff($candidates, $have));
        $copied = [];
        $failed = 0;
        foreach ($new as $id) {
            try {
                $this->copyOrder($src, $conv, $id, $copied);
            } catch (\Throwable $e) {
                $failed++;
                $this->error("order $id not copied: ".$e->getMessage());
                logger()->error('catch-up order failed', ['order' => $id, 'error' => $e->getMessage()]);
            }
        }
        $this->keepSequenceAhead();
        $this->line($copied ? 'copied '.count($copied).' order(s): #'.implode(', #', $copied) : 'no new orders on the old site');

        return $failed ? self::FAILURE : self::SUCCESS;
    }

    private function copyOrder($src, ValueConverter $conv, string $id, array &$copied): void
    {
            DB::transaction(function () use ($src, $conv, $id, &$copied) {
                if (DB::table('orders')->where('id', $id)->lockForUpdate()->exists()) {
                    return;
                }
                $order = $src->table('orders')->where('id', $id)->first();
                if (! $order) {
                    return;
                }
                if ($order->customer_id && ! DB::table('customers')->where('id', $order->customer_id)->exists()) {
                    if ($c = $src->table('customers')->where('id', $order->customer_id)->first()) {
                        DB::table('customers')->insert($this->row('customers', $c, $conv));
                    }
                }
                DB::table('orders')->insert($this->row('orders', $order, $conv));
                foreach (self::CHILDREN as $t) {
                    foreach ($src->table($t)->where('order_id', $id)->get() as $r) {
                        DB::table($t)->insertOrIgnore($this->row($t, $r, $conv));
                    }
                }
                foreach (DB::table('order_items')->where('order_id', $id)->get(['product_id', 'color', 'quantity']) as $it) {
                    $this->takeStock($it->product_id, $it->color, (int) $it->quantity);
                }
                $copied[] = $order->order_number;
            });
    }

    /** One source row → this table's writable columns, values converted like the import. */
    private function row(string $table, object $r, ValueConverter $conv): array
    {
        static $cols = [];
        if (! isset($cols[$table])) {
            foreach (Schema::getColumns($table) as $c) {
                if (empty($c['generation'])) {
                    $cols[$table][$c['name']] = \App\Support\Rest\JsonColumns::type($table, $c['name'], $c['type_name']);
                }
            }
        }
        $out = [];
        foreach ($cols[$table] as $name => $type) {
            if (property_exists($r, $name)) {
                $out[$name] = $conv->convert($r->{$name}, $type);
            }
        }

        return $out;
    }

    /** Same variant choice as place-order; never below zero (the old site already accepted the order). */
    private function takeStock(?string $productId, ?string $color, int $qty): void
    {
        if (! $productId || $qty <= 0) {
            return;
        }
        $color = $color !== null && trim($color) !== '' ? trim($color) : null;
        $q = DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->where('pv.product_id', $productId)
            ->where(fn ($w) => $color !== null ? $w->whereRaw('lower(c.name) = lower(?)', [$color]) : $w->whereNull('pv.color_id'))
            ->orderBy('pv.created_at')->limit(1)->lockForUpdate();
        $v = $q->first(['pv.id', 'pv.stock']);
        if (! $v && $color === null) {
            $v = DB::table('product_variants')->where('product_id', $productId)->orderBy('created_at')->limit(1)->lockForUpdate()->first(['id', 'stock']);
        }
        if ($v) {
            DB::table('product_variants')->where('id', $v->id)->update(['stock' => max(0, (int) $v->stock - $qty)]);
        }
    }

    /** New orders here must never reuse a number the old site handed out. */
    private function keepSequenceAhead(): void
    {
        $max = (int) DB::table('orders')->whereRaw("order_number REGEXP '^[0-9]+$'")->max(DB::raw('CAST(order_number AS UNSIGNED)'));
        DB::table('sequences')->where('name', 'order_number')->where('value', '<', $max)->update(['value' => $max]);
    }
}
