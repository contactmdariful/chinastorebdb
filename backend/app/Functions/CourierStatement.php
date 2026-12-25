<?php

namespace App\Functions;

use App\Support\Finance\SheetRows;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Courier payment statement import (Accounting → Courier statement): the Steadfast payment file lists each
 * parcel with the shipping charge, COD charge and cash collected. "preview" matches rows to orders;
 * "apply" stores the charges on those orders (source "statement"). Order statuses are never changed.
 *
 * Body: { action: "preview"|"apply", file_name, file_base64, payment_ref? }
 */
final class CourierStatement extends EdgeFunction
{
    private const MAX_BYTES = 5 * 1024 * 1024;

    /** Header names (lower-case) → field. */
    private const HEADERS = [
        'order id' => 'consignment_id', 'consignment id' => 'consignment_id', 'tracking code' => 'tracking_code', 'invoice' => 'invoice',
        'delivery status' => 'delivery_status', 'cod amount' => 'cod_amount', 'shipping charge' => 'shipping_charge', 'delivery charge' => 'shipping_charge',
        'cod charge' => 'cod_charge', 'payment status' => 'payment_status', 'delivery time' => 'delivery_time', 'approved at' => 'approved_at',
    ];

    public function handle(Request $request, string $subpath): Response
    {
        $user = $request->user();
        $acc = $user?->access();
        if (! $acc || ! ($acc->hasRole('super_admin', 'admin') || $acc->can('accounting.view'))) {
            return $this->json(['error' => 'Not allowed'], $user ? 403 : 401);
        }
        $b = json_decode($request->getContent() ?: '{}', true);
        $b = is_array($b) ? $b : [];
        $action = $b['action'] ?? 'preview';
        $bytes = base64_decode((string) ($b['file_base64'] ?? ''), true);
        if ($bytes === false || $bytes === '') {
            return $this->json(['error' => 'Choose the courier payment file'], 400);
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            return $this->json(['error' => 'File too large (max 5 MB)'], 400);
        }
        $name = mb_substr((string) ($b['file_name'] ?? 'statement'), 0, 120);
        try {
            $rows = SheetRows::read($bytes, $name);
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage()], 400);
        }
        $parsed = $this->parse($rows);
        if (isset($parsed['error'])) {
            return $this->json($parsed, 400);
        }
        $ref = trim((string) ($b['payment_ref'] ?? ''));
        if ($ref === '' && preg_match('/(SFC-\d+)/i', $name, $m)) {
            $ref = strtoupper($m[1]);
        }
        $ref = mb_substr($ref, 0, 60);

        $matched = [];
        $unmatched = [];
        foreach ($parsed['rows'] as $r) {
            $order = $this->findOrder($r);
            if (! $order) {
                $unmatched[] = ['consignment_id' => $r['consignment_id'], 'tracking_code' => $r['tracking_code'], 'delivery_status' => $r['delivery_status'],
                    'shipping_charge' => $r['shipping_charge']];

                continue;
            }
            $matched[] = ['order' => $order, 'row' => $r];
        }

        $summary = [
            'payment_ref' => $ref ?: null,
            'rows' => count($parsed['rows']),
            'matched' => count($matched),
            'unmatched' => $unmatched,
            'shipping_charge_total' => round(array_sum(array_map(fn ($m) => (float) $m['row']['shipping_charge'], $matched)), 2),
            'cod_charge_total' => round(array_sum(array_map(fn ($m) => (float) $m['row']['cod_charge'], $matched)), 2),
            'cod_total' => round(array_sum(array_map(fn ($m) => (float) $m['row']['cod_amount'], $matched)), 2),
            'orders' => array_map(fn ($m) => [
                'order_id' => $m['order']->id, 'order_number' => $m['order']->order_number, 'our_status' => $m['order']->status,
                'courier_status' => $m['row']['delivery_status'], 'shipping_charge' => $m['row']['shipping_charge'], 'cod_charge' => $m['row']['cod_charge'],
                'cod_amount' => $m['row']['cod_amount'], 'customer_paid_shipping' => round((float) $m['order']->shipping_cost, 2),
                'previous_charge' => $m['order']->courier_charge === null ? null : round((float) $m['order']->courier_charge, 2),
                'status_mismatch' => $this->mismatch($m['order']->status, $m['row']['delivery_status']),
            ], $matched),
        ];
        if ($action !== 'apply') {
            return $this->json($summary);
        }

        $now = now('UTC')->format('Y-m-d H:i:s.u');
        DB::transaction(function () use ($matched, $ref, $now, $user) {
            foreach ($matched as $m) {
                $o = $m['order'];
                $r = $m['row'];
                $changes = ['courier_charge' => $r['shipping_charge'], 'cod_charge' => $r['cod_charge'], 'cod_collected' => $r['cod_amount'],
                    'courier_charge_source' => 'statement'];
                if ($ref !== '') {
                    $changes['courier_payment_ref'] = $ref;
                }
                if (strcasecmp($r['payment_status'], 'paid') === 0) {
                    $changes['courier_paid_at'] = $o->courier_paid_at ?? $now;
                }
                if (! $o->delivered_at && in_array($o->status, ['delivered', 'partial_delivered'], true) && $r['delivery_time']) {
                    $changes['delivered_at'] = $r['delivery_time'];
                }
                DB::table('orders')->where('id', $o->id)->update($changes);
                DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'event_type' => 'courier_statement',
                    'field' => 'courier_charge', 'old_value' => $o->courier_charge, 'new_value' => (string) $r['shipping_charge'], 'source' => 'staff',
                    'actor_id' => $user->id, 'details' => json_encode(['payment_ref' => $ref, 'cod_amount' => $r['cod_amount'], 'cod_charge' => $r['cod_charge']]),
                    'created_at' => $now]);
            }
        });

        return $this->json(['applied' => count($matched)] + $summary);
    }

    private function parse(array $rows): array
    {
        $map = null;
        $out = [];
        foreach ($rows as $line) {
            if ($map === null) {
                $candidate = [];
                foreach ($line as $i => $h) {
                    $key = self::HEADERS[strtolower(trim($h))] ?? null;
                    if ($key && ! isset($candidate[$key])) {
                        $candidate[$key] = $i;
                    }
                }
                if (isset($candidate['shipping_charge']) && (isset($candidate['consignment_id']) || isset($candidate['invoice']) || isset($candidate['tracking_code']))) {
                    $map = $candidate;
                }

                continue;
            }
            $get = fn (string $k) => isset($map[$k]) ? trim((string) ($line[$map[$k]] ?? '')) : '';
            $money = fn (string $k) => is_numeric(str_replace(',', '', $get($k))) ? round((float) str_replace(',', '', $get($k)), 2) : 0.0;
            if ($get('consignment_id') === '' && $get('invoice') === '' && $get('tracking_code') === '') {
                continue;
            }
            $out[] = [
                'consignment_id' => $get('consignment_id'), 'tracking_code' => $get('tracking_code'), 'invoice' => $get('invoice'),
                'delivery_status' => $get('delivery_status'), 'payment_status' => $get('payment_status'),
                'cod_amount' => $money('cod_amount'), 'shipping_charge' => $money('shipping_charge'), 'cod_charge' => $money('cod_charge'),
                'delivery_time' => $this->dhakaTime($get('delivery_time')),
            ];
        }
        if ($map === null) {
            return ['error' => 'Could not find the columns (Order ID / Invoice and Shipping Charge) in this file'];
        }

        return ['rows' => $out];
    }

    /** "2026-11-28 01:23:07 pm" (Dhaka) → UTC datetime. */
    private function dhakaTime(string $v): ?string
    {
        if ($v === '') {
            return null;
        }
        try {
            return \Carbon\CarbonImmutable::parse($v, 'Asia/Dhaka')->utc()->format('Y-m-d H:i:s.u');
        } catch (\Throwable) {
            return null;
        }
    }

    private function findOrder(array $r): ?object
    {
        $cols = ['id', 'order_number', 'status', 'shipping_cost', 'courier_charge', 'courier_paid_at', 'delivered_at', 'consignment_id'];
        $q = fn () => DB::table('orders')->where('is_deleted', false);
        if ($r['invoice'] !== '' && Str::isUuid($r['invoice']) && ($o = $q()->where('id', $r['invoice'])->first($cols))) {
            return $o;
        }
        if ($r['invoice'] !== '' && ($o = $q()->where('courier_invoice', $r['invoice'])->first($cols))) {
            return $o;
        }
        if ($r['consignment_id'] !== '' && ($o = $q()->where('consignment_id', $r['consignment_id'])->first($cols))) {
            return $o;
        }
        if ($r['tracking_code'] !== '' && ($o = $q()->where('tracking_code', $r['tracking_code'])->first($cols))) {
            return $o;
        }

        return null;
    }

    private function mismatch(string $ours, string $courier): ?string
    {
        $c = strtolower($courier);
        $expected = match (true) {
            str_contains($c, 'partial') => 'partial_delivered',
            str_contains($c, 'deliver') => 'delivered',
            str_contains($c, 'return') || str_contains($c, 'cancel') => 'returned',
            default => null,
        };

        return $expected && $expected !== $ours ? "Courier says \"$courier\", order is \"$ours\"" : null;
    }
}
