<?php

namespace App\Support\Courier;

use App\Support\Finance\OrderFinance;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Steadfast payouts → order money. GET /payments lists payouts; GET /payments/{id} lists the parcels in one payout.
 * A payout carries the totals the courier really took: due_bills (delivery charges, returns included) and charges
 * (COD fee, about 1% of cash after delivery charges). Parcels carry cod_amount and status but no per-parcel charge, so:
 *  - a charge already known exactly (webhook, payment file, staff) is kept and taken out of due_bills;
 *  - the rest of due_bills is spread over the other parcels by zone (estimate inside/outside Dhaka), whole taka;
 *    with one parcel, or parcels of one zone, this is the exact charge;
 *  - the COD fee is spread by each parcel's cash after its delivery charge.
 * Only finance columns of orders are written (never status). Read-only calls to Steadfast.
 */
final class SteadfastPayments
{
    private const BASE = CourierApi::STEADFAST;

    private const EXACT = ['webhook', 'statement', 'manual'];

    /** @return array{payments:int, fetched:int, parcels:int, orders_updated:int, unmatched:int, errors:list<string>} */
    public static function sync(bool $full = false): array
    {
        $out = ['payments' => 0, 'fetched' => 0, 'parcels' => 0, 'orders_updated' => 0, 'unmatched' => 0, 'errors' => []];
        $c = DB::table('couriers')->where('code', 'steadfast')->whereNotNull('api_key')->first();
        if (! $c || ! $c->api_key || ! $c->api_secret) {
            $out['errors'][] = 'Steadfast API key is not set';

            return $out;
        }
        $h = ['Api-Key' => $c->api_key, 'Secret-Key' => $c->api_secret, 'Accept' => 'application/json'];

        $list = [];
        for ($page = 1; $page <= 50; $page++) {
            $r = Http::withHeaders($h)->timeout(30)->retry(2, 1000, throw: false)->get(self::BASE.'/payments', ['page' => $page]);
            if (! $r->successful()) {
                $out['errors'][] = 'payments page '.$page.': HTTP '.$r->status();
                break;
            }
            $new = 0;
            foreach ((array) ($r->json('payments') ?? []) as $p) {
                if (is_array($p) && ! empty($p['payment_id']) && ! isset($list[$p['payment_id']])) {
                    $list[$p['payment_id']] = $p;
                    $new++;
                }
            }
            if ($new === 0) {
                break;
            }
        }
        $out['payments'] = count($list);
        $done = DB::table('courier_payments')->where('status', 'paid')->pluck('payment_id')->flip();

        foreach ($list as $id => $p) {
            if (! $full && isset($done[$id]) && ($p['status_label'] ?? '') === 'paid') {
                continue;
            }
            $r = Http::withHeaders($h)->timeout(30)->retry(2, 1000, throw: false)->get(self::BASE.'/payments/'.rawurlencode((string) $id));
            $d = $r->successful() ? $r->json('payment') : null;
            if (! is_array($d)) {
                $out['errors'][] = "payment $id: HTTP ".$r->status();

                continue;
            }
            $out['fetched']++;
            $res = self::apply($d + $p);
            $out['parcels'] += $res['parcels'];
            $out['orders_updated'] += $res['updated'];
            $out['unmatched'] += $res['unmatched'];
        }

        return $out;
    }

    /** One payout with its consignments → orders. Public for tests. */
    public static function apply(array $p): array
    {
        $cfg = OrderFinance::config();
        $id = (string) $p['payment_id'];
        $num = fn ($v) => is_numeric($v) ? (float) $v : 0.0;
        $parcels = array_values(array_filter((array) ($p['consignments'] ?? []), 'is_array'));
        $paid = strtolower((string) ($p['status_label'] ?? '')) === 'paid';
        $paidAt = self::utc($p['paid_at'] ?? null);

        $rows = [];
        foreach ($parcels as $x) {
            $o = self::findOrder($x);
            $status = strtolower((string) ($x['status'] ?? ''));
            $collected = str_contains($status, 'deliver') ? $num($x['cod_amount'] ?? 0) : 0.0;
            $exact = $o && in_array($o->courier_charge_source, self::EXACT, true) && $o->courier_charge !== null ? (float) $o->courier_charge : null;
            $weight = $o && $o->shipping_zone === 'inside_dhaka' ? $cfg['estimate_inside_dhaka'] : $cfg['estimate_outside_dhaka'];
            $rows[] = ['order' => $o, 'collected' => $collected, 'exact' => $exact, 'weight' => max(1.0, $weight)];
        }

        // Delivery charges: exact ones stay, the rest of due_bills is spread by zone in whole taka.
        $due = $num($p['due_bills'] ?? 0);
        $open = array_keys(array_filter($rows, fn ($r) => $r['exact'] === null));
        $left = max(0.0, $due - array_sum(array_map(fn ($r) => $r['exact'] ?? 0, $rows)));
        $w = array_sum(array_map(fn ($i) => $rows[$i]['weight'], $open));
        $given = 0.0;
        foreach ($open as $n => $i) {
            $share = $n === count($open) - 1 ? $left - $given : round($left * $rows[$i]['weight'] / $w);
            $rows[$i]['charge'] = max(0.0, $share);
            $given += $rows[$i]['charge'];
        }
        foreach ($rows as $i => $r) {
            $rows[$i]['charge'] ??= $r['exact'];
        }

        // COD fee: spread by cash after delivery charge.
        $fee = $num($p['charges'] ?? 0);
        $base = array_map(fn ($r) => max(0.0, $r['collected'] - (float) $r['charge']), $rows);
        $sumBase = array_sum($base) ?: 1.0;
        $givenFee = 0.0;
        $last = count($rows) - 1;
        foreach ($rows as $i => $r) {
            $rows[$i]['fee'] = $i === $last ? round($fee - $givenFee, 2) : round($fee * $base[$i] / $sumBase, 2);
            $givenFee += $rows[$i]['fee'];
        }

        $updated = 0;
        $unmatched = 0;
        foreach ($rows as $r) {
            $o = $r['order'];
            if (! $o) {
                $unmatched++;

                continue;
            }
            $changes = ['cod_charge' => max(0.0, $r['fee']), 'cod_collected' => $r['collected'], 'courier_payment_ref' => $id];
            if ($r['exact'] === null) {
                $changes['courier_charge'] = $r['charge'];
                $changes['courier_charge_source'] = 'payment';
            }
            if ($o->courier_charge_source === 'manual') {
                unset($changes['cod_charge']);
            }
            if ($paid && $paidAt) {
                $changes['courier_paid_at'] = $paidAt;
            }
            DB::table('orders')->where('id', $o->id)->update($changes);
            $updated++;
        }

        $row = ['courier' => 'steadfast', 'method' => mb_substr((string) ($p['method'] ?? ''), 0, 40) ?: null,
            'status' => mb_substr((string) ($p['status_label'] ?? ''), 0, 30) ?: null,
            'amount' => $num($p['amount'] ?? 0), 'due_bills' => $due, 'paid_bills' => $num($p['paid_bills'] ?? 0), 'charges' => $fee,
            'total' => $num($p['total'] ?? 0), 'parcels' => count($rows), 'matched_orders' => $updated,
            'requested_at' => self::utc($p['created_at'] ?? null), 'paid_at' => $paidAt, 'synced_at' => now('UTC')->format('Y-m-d H:i:s.u')];
        DB::table('courier_payments')->updateOrInsert(['payment_id' => $id], $row);

        return ['parcels' => count($rows), 'updated' => $updated, 'unmatched' => $unmatched];
    }

    private static function findOrder(array $x): ?object
    {
        $cols = ['id', 'status', 'shipping_zone', 'courier_charge', 'courier_charge_source'];
        $q = fn () => DB::table('orders')->where('is_deleted', false);
        $cid = (string) ($x['consignment_id'] ?? '');
        $inv = (string) ($x['invoice'] ?? '');
        $tc = (string) ($x['tracking_code'] ?? '');

        return ($cid !== '' ? $q()->where('consignment_id', $cid)->first($cols) : null)
            ?? (Str::isUuid($inv) ? $q()->where('id', $inv)->first($cols) : null)
            ?? ($inv !== '' ? $q()->where('courier_invoice', $inv)->first($cols) : null)
            ?? ($tc !== '' ? $q()->where('tracking_code', $tc)->first($cols) : null);
    }

    /** Steadfast payout times are Dhaka wall time ("2026-11-29 11:42:11"). */
    private static function utc(mixed $v): ?string
    {
        if (! is_string($v) || trim($v) === '') {
            return null;
        }
        try {
            return \Carbon\CarbonImmutable::parse($v, 'Asia/Dhaka')->utc()->format('Y-m-d H:i:s.u');
        } catch (\Throwable) {
            return null;
        }
    }
}
