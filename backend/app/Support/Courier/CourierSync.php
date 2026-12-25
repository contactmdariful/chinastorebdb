<?php

namespace App\Support\Courier;

use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Body of sync-courier-status: one status pass over shipped parcels, then the Steadfast return pass. */
final class CourierSync
{
    /** @param list<string> $orderIds only these orders (admin "Sync"); empty = every shipped parcel */
    public static function run(array $orderIds = [], array $opts = []): array
    {
        $couriers = DB::table('couriers')->get(['id', 'code', 'api_key', 'api_secret', 'settings', 'is_active'])->keyBy('id')->all();

        // Walk one fixed candidate list per run, claiming each chunk by ID (claiming "the oldest N"
        // repeatedly returned the same unchanged orders forever).
        $candidates = $orderIds;
        if ($candidates === []) {
            $candidates = DB::table('orders')->whereIn('status', ['shipped', 'partial_delivered'])->whereNotNull('consignment_id')
                ->whereNotNull('courier_id')->orderBy('updated_at')->limit(500)->pluck('id')->all();
            // Shuffled, so a run that cannot finish every parcel leaves different ones for the next run.
            shuffle($candidates);
        }
        $summary = (new CourierPoll($couriers, $opts))->run($candidates);

        // Return pass: parcels coming back (Partial Delivered, courier-cancelled, Returned not yet
        // received). Steadfast's tracking history shows the return list; the database decides.
        $returns = null;
        try {
            $q = DB::table('orders')->whereIn('status', ['partial_delivered', 'cancelled', 'returned'])->whereNotNull('consignment_id')
                ->whereNotNull('courier_id')->where('return_status', '!=', 'inspected')
                ->where('updated_at', '>=', now('UTC')->subDays(45)->format('Y-m-d H:i:s.u'))->limit(60);
            if ($orderIds !== []) {
                $q->whereIn('id', $orderIds);
            }
            $rows = $q->get(['id', 'return_status', 'courier_id', 'courier_invoice'])
                ->filter(fn ($r) => strtolower((string) ($couriers[$r->courier_id]->code ?? '')) === 'steadfast')->values()->all();
            $texts = self::steadfastTrackings($rows, $couriers);
            $returns = CourierReturn::runPass($rows, fn ($o) => $texts[$o->id] ?? null);
        } catch (\Throwable) { /* the main status sync result is still returned */
        }

        return $summary + ['returns' => $returns];
    }

    /** trackings_by_invoice texts per order, four parcels at a time; null when unreadable. */
    private static function steadfastTrackings(array $rows, array $couriers): array
    {
        $out = [];
        foreach (array_chunk($rows, 4) as $group) {
            $send = [];
            foreach ($group as $o) {
                $c = $couriers[$o->courier_id] ?? null;
                if (! $c || ! $c->api_key || ! $c->api_secret) {
                    $out[$o->id] = null;
                } else {
                    $send[$o->id] = $c;
                }
            }
            if ($send === []) {
                continue;
            }
            $invoiceOf = [];
            foreach ($group as $o) {
                $invoiceOf[$o->id] = (string) (($o->courier_invoice ?? null) ?: $o->id);
            }
            $responses = Http::pool(fn (Pool $pool) => array_map(fn ($id) => $pool->as($id)->timeout(10)
                ->withHeaders(['Api-Key' => $send[$id]->api_key, 'Secret-Key' => $send[$id]->api_secret])
                ->get(CourierApi::STEADFAST.'/trackings_by_invoice/'.rawurlencode($invoiceOf[$id] ?? $id)), array_keys($send)));
            foreach (array_keys($send) as $id) {
                $r = $responses[$id] ?? null;
                if (! $r instanceof \Illuminate\Http\Client\Response || ! $r->successful()) {
                    $out[$id] = null;

                    continue;
                }
                $data = json_decode($r->body(), true);
                $list = is_array($data) && is_array($data['tracking'] ?? null) && array_is_list($data['tracking']) ? $data['tracking'] : null;
                $out[$id] = $list === null ? null : array_map(fn ($t) => is_array($t) && isset($t['text']) ? CourierApi::js($t['text']) : '', $list);
            }
        }

        return $out;
    }
}
