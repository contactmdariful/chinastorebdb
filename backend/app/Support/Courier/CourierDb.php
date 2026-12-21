<?php

namespace App\Support\Courier;

use App\Support\Orders\OrderStock;
use App\Support\Db\Rows;
use App\Support\Rest\Hooks\OrderTriggers;
use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Ports of the courier Postgres functions (read from Supabase, Nov 2026):
 * apply_courier_status, claim_courier_sync_orders, release_courier_sync_lease,
 * courier_status_snapshot, courier_status_version, courier_return_signal.
 */
final class CourierDb
{
    private const OUTCOMES = ['final_delivered', 'provisional', 'intermediate', 'cancelled', 'partial', 'returned', 'unknown'];

    private static function now(): string
    {
        return now('UTC')->format('Y-m-d H:i:s.u');
    }

    /** courier_status_version(): changes whenever the order's status history changes. */
    public static function version(string $orderId): string
    {
        $r = DB::table('order_events')->where('order_id', $orderId)->where('field', 'status')
            ->selectRaw('count(*) as n, max(created_at) as at')->first();

        return $r->n.':'.($r->at ?? 'initial');
    }

    /** courier_status_snapshot() */
    public static function snapshot(string $orderId): ?array
    {
        $status = DB::table('orders')->where('id', $orderId)->value('status');

        return $status === null ? null : ['status' => $status, 'status_version' => self::version($orderId)];
    }

    /** apply_courier_status(): one atomic, audited decision about a courier status. */
    public static function apply(array $in): array
    {
        $provider = $in['provider'] ?? null;
        $source = $in['source'] ?? null;
        $raw = $in['raw_status'] ?? null;
        $outcome = $in['outcome'] ?? null;
        $target = $in['target'] ?? null;
        if (! CourierStatus::isProvider($provider) || ! in_array($source, ['webhook', 'polling'], true) || ! in_array($outcome, self::OUTCOMES, true)
            || ! is_string($raw) || mb_strlen($raw) < 1 || mb_strlen($raw) > 100 || ($in['expected_status'] ?? null) === null || ($in['expected_version'] ?? null) === null) {
            return ['result' => 'failed', 'reason' => 'invalid_input'];
        }
        // Only a verified outcome may carry a status target; Delivered requires a final full delivery.
        $pairs = [['final_delivered', 'delivered'], ['cancelled', 'cancelled'], ['returned', 'returned'], ['intermediate', 'shipped'], ['partial', 'partial_delivered']];
        if ($target !== null && ! in_array([$outcome, $target], $pairs, true)) {
            return ['result' => 'failed', 'reason' => 'invalid_target'];
        }

        try {
            return DB::transaction(function () use ($in, $provider, $source, $raw, $outcome, $target) {
                $orderId = $in['order_id'];
                $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
                if (! $order) {
                    return ['result' => 'failed', 'reason' => 'order_not_found'];
                }
                $cur = $order->status;
                $lease = $in['lease_token'] ?? null;
                if ($source === 'polling' && ! DB::table('courier_sync_leases')->where('order_id', $orderId)->where('lease_token', $lease)
                    ->where('lease_until', '>=', self::now())->exists()) {
                    return ['result' => 'stale', 'reason' => 'lease_lost', 'previous_status' => $cur, 'status' => $cur];
                }

                $ver = self::version($orderId);

                $final = $cur;
                $why = null;
                // An admin "undo delivery" starts the courier history afresh: the same courier status can apply again after it.
                $undoneAt = DB::table('order_events')->where('order_id', $orderId)->where('event_type', 'delivery_undone')->max('created_at');
                $decided = DB::table('courier_status_events')->where('order_id', $orderId)->whereIn('result', ['applied', 'ignored'])
                    ->when($undoneAt !== null, fn ($q) => $q->where('created_at', '>', $undoneAt))->get(['event_key', 'result']);
                // Keys after an undo carry its time, so the unique (order, accepted key) index takes the same status again.
                $k = $provider.':'.mb_strtolower($raw).':'.$cur.($undoneAt !== null ? '@'.$undoneAt : '');
                $prefix = $provider.':'.mb_strtolower($raw).':';
                $duplicate = $decided->contains(fn ($e) => $e->event_key === $k
                    || ($e->result === 'applied' && mb_substr($e->event_key, 0, mb_strlen($prefix)) === $prefix));

                if ($cur !== $in['expected_status'] || $ver !== $in['expected_version']) {
                    $res = 'stale';
                    $why = 'state_changed';
                } elseif ($duplicate) {
                    // Same status already decided in this order state, or already applied in any state.
                    $res = 'duplicate';
                } elseif ($target === null) {
                    $res = 'ignored';
                    $why = 'not_final_'.$outcome;
                } elseif (in_array($cur, ['delivered', 'returned', 'cancelled'], true)) {
                    $res = 'ignored';
                    $why = 'terminal_state';
                } elseif ($target === $cur) {
                    $res = 'ignored';
                    $why = 'no_change';
                } elseif (($target === 'shipped' && $cur !== 'confirmed')
                    || ($target === 'partial_delivered' && $cur !== 'shipped')
                    || (in_array($target, ['delivered', 'returned', 'cancelled'], true) && ! in_array($cur, ['shipped', 'partial_delivered'], true))) {
                    // Pre-Shipped events are recorded only; from Partial Delivered only a final event may continue.
                    $res = 'ignored';
                    $why = 'transition_not_allowed';
                } else {
                    Rows::updateOne('orders', (array) $order, ['status' => $target]);
                    WriteHooks::afterWrite('orders');
                    $res = 'applied';
                    $final = $target;
                }

                if ($res !== 'duplicate') {
                    DB::table('courier_status_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'provider' => $provider,
                        'source' => $source, 'raw_status' => $raw, 'outcome' => $outcome, 'target_status' => $target, 'event_key' => $k,
                        'result' => $res, 'reason' => $why, 'previous_status' => $cur, 'resulting_status' => $final]);
                }
                if ($source === 'polling') {
                    DB::table('courier_sync_leases')->where('order_id', $orderId)->where('lease_token', $lease)->delete();
                }

                return ['result' => $res, 'reason' => $why, 'previous_status' => $cur, 'status' => $final];
            });
        } catch (\Throwable $e) {
            Log::error('APPLY_COURIER_STATUS', ['error' => $e->getMessage()]);

            return ['result' => 'failed', 'reason' => 'database'];
        }
    }

    /**
     * claim_courier_sync_orders(): lease up to $limit shipped / partial-delivered parcels (optionally only
     * $ids) that nobody else holds. Parallel runs skip each other's rows.
     *
     * @return list<array{id: string, order_number: ?string, status: string, courier_id: string, consignment_id: string, tracking_code: ?string, status_version: string, lease_token: string}>
     */
    public static function claim(int $limit, ?array $ids = null, int $leaseSeconds = 300): array
    {
        if ($limit < 1 || $limit > 500 || $leaseSeconds < 30 || $leaseSeconds > 900) {
            throw new \InvalidArgumentException('Invalid claim request');
        }
        if ($ids === []) {
            return [];
        }

        return DB::transaction(function () use ($limit, $ids, $leaseSeconds) {
            $now = self::now();
            $q = DB::table('orders as o')->whereIn('o.status', ['shipped', 'partial_delivered'])->whereNotNull('o.consignment_id')->whereNotNull('o.courier_id')
                ->whereNotExists(fn ($x) => $x->from('courier_sync_leases as l')->whereColumn('l.order_id', 'o.id')->where('l.lease_until', '>=', $now))
                ->orderBy('o.updated_at')->orderBy('o.id')->limit($limit)->lock('FOR UPDATE SKIP LOCKED');
            if ($ids !== null) {
                $q->whereIn('o.id', $ids);
            }
            $out = [];
            foreach ($q->get(['o.id', 'o.order_number', 'o.status', 'o.courier_id', 'o.consignment_id', 'o.tracking_code']) as $r) {
                $token = (string) Str::uuid();
                DB::table('courier_sync_leases')->where('order_id', $r->id)->where('lease_until', '<', $now)->delete();
                $ok = DB::table('courier_sync_leases')->insertOrIgnore(['order_id' => $r->id, 'lease_token' => $token,
                    'lease_until' => now('UTC')->addSeconds($leaseSeconds)->format('Y-m-d H:i:s.u')]);
                if ($ok !== 1) {
                    continue;
                }
                $out[] = ['id' => $r->id, 'order_number' => $r->order_number, 'status' => $r->status, 'courier_id' => $r->courier_id,
                    'consignment_id' => $r->consignment_id, 'tracking_code' => $r->tracking_code,
                    'status_version' => self::version($r->id), 'lease_token' => $token];
            }

            return $out;
        });
    }

    public static function release(string $orderId, ?string $token): void
    {
        DB::table('courier_sync_leases')->where('order_id', $orderId)->where('lease_token', $token)->delete();
    }

    /**
     * courier_return_signal(): "expected" marks the return as on its way; "received" sets Returned and
     * restocks every item as good, once (return_status 'inspected' blocks repeats).
     */
    public static function returnSignal(string $orderId, string $signal, string $source, ?string $note): array
    {
        if (! in_array($signal, ['expected', 'received'], true) || ! in_array($source, ['webhook', 'polling'], true)) {
            return ['result' => 'failed', 'reason' => 'invalid_input'];
        }
        try {
            return DB::transaction(function () use ($orderId, $signal, $source, $note) {
                $o = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
                if (! $o) {
                    return ['result' => 'failed', 'reason' => 'order_not_found'];
                }
                if (! (in_array($o->status, ['partial_delivered', 'returned'], true) || ($o->status === 'cancelled' && $o->consignment_id !== null))) {
                    return ['result' => 'ignored', 'reason' => 'not_eligible', 'status' => $o->status];
                }
                if ($o->return_status === 'inspected') {
                    return ['result' => 'duplicate', 'status' => $o->status];
                }
                $note300 = mb_substr($note ?? '', 0, 300);

                if ($signal === 'expected') {
                    if ($o->return_status === 'expected') {
                        return ['result' => 'duplicate', 'status' => $o->status];
                    }
                    Rows::updateOne('orders', (array) $o, ['return_status' => 'expected']);
                    WriteHooks::afterWrite('orders');
                    OrderTriggers::event($orderId, 'return_expected', null, null, null, 'courier', null, ['via' => $source, 'note' => $note300]);

                    return ['result' => 'applied', 'signal' => 'expected', 'status' => $o->status];
                }

                if ($o->status === 'partial_delivered') {
                    // Which units stayed with the customer is not in the courier's data: restock only when the cash proves nothing was sold.
                    if (! OrderStock::partialAllBack($o, DB::table('order_items')->where('order_id', $orderId)->get(['quantity', 'total']))) {
                        return ['result' => 'ignored', 'reason' => 'needs_item_choice', 'status' => $o->status];
                    }
                } elseif ($o->status !== 'returned') {
                    Rows::updateOne('orders', (array) $o, ['status' => 'returned']);
                }
                $restocked = 0;
                foreach (DB::table('order_items')->where('order_id', $orderId)->orderBy('created_at')->orderBy('id')->get() as $oi) {
                    if (DB::table('return_inspections')->where('order_item_id', $oi->id)->exists()) {
                        continue;
                    }
                    $vid = null;
                    if ($oi->quantity > 0) {
                        $v = DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')
                            ->where('pv.product_id', $oi->product_id)
                            ->where(fn ($q) => $q->where(fn ($x) => $x->whereNull('pv.color_id')->whereRaw('? is null', [$oi->color]))
                                ->orWhereRaw('lower(c.name) = lower(?)', [$oi->color])->orWhereNull('pv.color_id'))
                            ->where(fn ($q) => $q->whereRaw("coalesce(?, '') = ''", [$oi->size])->orWhere('s.name', $oi->size)->orWhereNull('pv.size_id'))
                            ->orderByRaw('(lower(c.name) = lower(?)) is null, (lower(c.name) = lower(?)) desc', [$oi->color, $oi->color])->orderBy('pv.created_at')
                            ->lockForUpdate()->first(['pv.id', 'pv.stock']);
                        if ($v) {
                            $vid = $v->id;
                            DB::table('stock_adjustments')->insert(['id' => (string) Str::uuid(), 'variant_id' => $v->id, 'product_id' => $oi->product_id,
                                'previous_stock' => $v->stock, 'new_stock' => $v->stock + $oi->quantity, 'adjustment' => $oi->quantity, 'reason' => 'returned',
                                'notes' => 'Courier confirmed return, order '.$orderId, 'adjusted_by' => null]);
                            DB::table('product_variants')->where('id', $v->id)->increment('stock', $oi->quantity);
                            $restocked += $oi->quantity;
                        }
                    }
                    DB::table('return_inspections')->insert(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'order_item_id' => $oi->id,
                        'good_qty' => $oi->quantity, 'damaged_qty' => 0, 'note' => 'Auto: courier confirmed return received',
                        'restocked' => (int) ($vid !== null), 'inspected_by' => null]);
                }
                if ($restocked > 0) {
                    WriteHooks::afterUpdate('product_variants', [], []); // stock changed: bump the storefront revision
                    WriteHooks::afterWrite('product_variants');
                }
                $now = (array) DB::table('orders')->where('id', $orderId)->first();
                Rows::updateOne('orders', $now, ['return_status' => 'inspected']);
                WriteHooks::afterWrite('orders');
                OrderTriggers::event($orderId, 'return_received', null, null, null, 'courier', null,
                    ['via' => $source, 'previous_status' => $o->status, 'restocked' => $restocked, 'note' => $note300]);

                return ['result' => 'applied', 'signal' => 'received', 'status' => $o->status === 'partial_delivered' ? 'partial_delivered' : 'returned', 'previous_status' => $o->status, 'restocked' => $restocked];
            });
        } catch (\Throwable $e) {
            Log::error('COURIER_RETURN_SIGNAL', ['error' => $e->getMessage()]);

            return ['result' => 'failed', 'reason' => 'database'];
        }
    }
}
