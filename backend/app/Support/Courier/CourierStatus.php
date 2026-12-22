<?php

namespace App\Support\Courier;

/**
 * Port of _shared/courierStatus.ts (rules part): which courier status means what. Shared by the
 * webhook and polling. Only statuses the integration already handled are listed; others are "unknown".
 */
final class CourierStatus
{
    private const TRANSIT = ['intermediate', 'shipped'];

    private const WAITING = ['intermediate', null];

    private const DELIVERED = ['final_delivered', 'delivered'];

    private const PARTIAL = ['partial', 'partial_delivered'];

    private const PROVISIONAL = ['provisional', null];

    private const RETURNED = ['returned', 'returned'];

    private const CANCELLED = ['cancelled', 'cancelled'];

    private const UNKNOWN = ['unknown', null];

    /** @return array<string, array<string, array{0: string, 1: ?string}>> */
    public static function rules(): array
    {
        return [
            // Webhooks send event names ("order.delivered"), the order info call a status slug.
            'pathao' => [
                'created' => self::WAITING, 'Pending' => self::WAITING, 'pickup-requested' => self::WAITING, 'assigned-for-pickup' => self::WAITING, 'pickup-failed' => self::WAITING,
                'Picked' => self::TRANSIT, 'at-the-sorting-hub' => self::TRANSIT, 'In Transit' => self::TRANSIT, 'received-at-last-mile-hub' => self::TRANSIT,
                'assigned-for-delivery' => self::TRANSIT, 'Out for Delivery' => self::TRANSIT, 'Hold' => self::TRANSIT, 'on-hold' => self::TRANSIT, 'delivery-failed' => self::TRANSIT,
                'Delivered' => self::DELIVERED, 'Partial Delivery' => self::PARTIAL,
                'Return' => self::PROVISIONAL, 'Return In Transit' => self::PROVISIONAL, 'return-id-created' => self::PROVISIONAL,
                'exchanged' => self::PROVISIONAL, 'pickup-cancelled' => self::PROVISIONAL,
                'Returned' => self::RETURNED, 'paid-return' => self::RETURNED, 'Returned to Merchant' => self::RETURNED,
                'Cancelled' => self::CANCELLED,
            ],
            'steadfast' => [
                'pending' => self::WAITING, 'in_review' => self::WAITING, 'hold' => self::TRANSIT, 'in_transit' => self::TRANSIT,
                'delivered' => self::DELIVERED, 'delivered_approval_pending' => self::PROVISIONAL,
                'partial_delivered' => self::PARTIAL, 'partial_delivered_approval_pending' => self::PROVISIONAL,
                'cancelled' => self::CANCELLED, 'cancelled_approval_pending' => self::PROVISIONAL,
                'unknown' => self::UNKNOWN, 'unknown_approval_pending' => self::UNKNOWN,
            ],
            'redx' => [
                'Pending' => self::WAITING, 'pickup-pending' => self::WAITING, 'Pickup' => self::TRANSIT, 'ready-for-delivery' => self::TRANSIT,
                'delivery-in-progress' => self::TRANSIT, 'agent-hold' => self::TRANSIT, 'agent-area-change' => self::TRANSIT, 'In Transit' => self::TRANSIT,
                'Delivered' => self::DELIVERED, 'partial-delivery' => self::PARTIAL,
                // "Return" and "agent-returning" mean on the way back; only "returned" is at the merchant.
                'Return' => self::PROVISIONAL, 'Return In Transit' => self::PROVISIONAL, 'agent-returning' => self::PROVISIONAL,
                'returned' => self::RETURNED, 'Cancelled' => self::CANCELLED,
            ],
            'carrybee' => [
                'created' => self::WAITING, 'pickup-requested' => self::WAITING, 'assigned-for-pickup' => self::WAITING, 'pickup-failed' => self::WAITING,
                'picked' => self::TRANSIT, 'at-the-sorting-hub' => self::TRANSIT, 'on-the-way-to-central-warehouse' => self::TRANSIT,
                'at-central-warehouse' => self::TRANSIT, 'in-transit' => self::TRANSIT, 'received-at-last-mile-hub' => self::TRANSIT,
                'assigned-for-delivery' => self::TRANSIT, 'delivery-on-hold' => self::TRANSIT, 'delivery-failed' => self::TRANSIT,
                'delivered' => self::DELIVERED, 'partial-delivery' => self::PARTIAL,
                'exchange' => self::PROVISIONAL, 'returned-at-sorting' => self::PROVISIONAL, 'pickup-cancelled' => self::PROVISIONAL,
                'returned' => self::RETURNED, 'paid-return' => self::RETURNED, 'returned-to-merchant' => self::RETURNED,
                'cancelled' => self::CANCELLED,
            ],
            'paperfly' => [
                'pending' => self::WAITING, 'picked' => self::TRANSIT, 'in_transit' => self::TRANSIT, 'assigned_for_delivery' => self::TRANSIT, 'on_hold' => self::TRANSIT,
                'delivered' => self::DELIVERED, 'partial' => self::PARTIAL,
                'return' => self::PROVISIONAL, 'return_transit' => self::PROVISIONAL, 'exchange' => self::PROVISIONAL,
                'return_to_merchant' => self::RETURNED,
            ],
            'ecourier' => [
                'Initiated' => self::WAITING, 'Picked Up' => self::TRANSIT, 'In Source Branch' => self::TRANSIT, 'In Transit' => self::TRANSIT,
                'In Destination Branch' => self::TRANSIT, 'On the way to Delivery' => self::TRANSIT, 'Delivery Rescheduled' => self::TRANSIT,
                'Delivered' => self::DELIVERED,
                'Delivery Failed' => self::PROVISIONAL, 'Returned to Origin Branch' => self::PROVISIONAL,
                'Returned to Merchant' => self::RETURNED, 'Order canceled' => self::CANCELLED,
            ],
        ];
    }

    public static function isProvider(mixed $v): bool
    {
        return is_string($v) && array_key_exists($v, self::rules());
    }

    /** "order.pickup-requested", "Pickup Requested" and "pickup_requested" are the same status. */
    private static function normalize(string $v): string
    {
        return preg_replace('/[\s_-]+/', '-', preg_replace('/^(order|parcel)\./', '', mb_strtolower(trim($v))));
    }

    /** What a status says about goods coming back: "expected", "received" or nothing. */
    public static function returnSignal(string $raw): ?string
    {
        return match (self::normalize($raw)) {
            'returned-to-merchant', 'return-to-merchant' => 'received',
            'return-id-created', 'return-in-transit', 'return-transit', 'agent-returning', 'returned-at-sorting' => 'expected',
            default => null,
        };
    }

    public static function isKnown(mixed $provider, mixed $raw): bool
    {
        return self::isProvider($provider) && is_string($raw) && array_key_exists($raw, self::rules()[$provider]);
    }

    /** @return array{provider: string, rawStatus: string, knownStatus: ?string, outcome: string, target: ?string} */
    public static function classify(string $provider, mixed $raw): array
    {
        $raw = is_string($raw) ? mb_substr(trim($raw), 0, 100) : '';
        $rules = self::rules()[$provider];
        $key = array_key_exists($raw, $rules) ? $raw : null;
        if ($key === null) {
            foreach (array_keys($rules) as $k) {
                if (self::normalize($k) === self::normalize($raw)) {
                    $key = $k;
                    break;
                }
            }
        }
        [$outcome, $target] = $key !== null ? $rules[$key] : self::UNKNOWN;

        return ['provider' => $provider, 'rawStatus' => $raw !== '' ? $raw : 'missing', 'knownStatus' => $key, 'outcome' => $outcome, 'target' => $target];
    }

    /** applyInput() */
    public static function input(string $orderId, array $c, string $source, array $snapshot, ?string $lease = null): array
    {
        return ['order_id' => $orderId, 'provider' => $c['provider'], 'source' => $source, 'raw_status' => $c['rawStatus'],
            'outcome' => $c['outcome'], 'target' => $c['target'], 'expected_status' => $snapshot['status'],
            'expected_version' => $snapshot['status_version'], 'lease_token' => $lease];
    }

    /**
     * applyWebhookClassification(): nothing external happens between snapshot and apply, so one fresh
     * re-read after a concurrent change is safe; the database rules then decide again.
     */
    public static function applyWebhook(string $orderId, array $c): array
    {
        $last = ['result' => 'failed', 'reason' => 'snapshot_unavailable'];
        for ($attempt = 0; $attempt < 2; $attempt++) {
            $snap = CourierDb::snapshot($orderId);
            if (! $snap) {
                return ['result' => 'failed', 'reason' => 'snapshot_unavailable'];
            }
            $last = CourierDb::apply(self::input($orderId, $c, 'webhook', $snap));
            if ($last['result'] !== 'stale') {
                return $last;
            }
        }

        return $last;
    }
}
