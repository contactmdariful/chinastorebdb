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
            'pathao' => [
                'Pending' => self::WAITING, 'Picked' => self::TRANSIT, 'In Transit' => self::TRANSIT, 'Out for Delivery' => self::TRANSIT, 'Hold' => self::TRANSIT,
                'Delivered' => self::DELIVERED, 'Partial Delivery' => self::PARTIAL,
                'Return In Transit' => self::PROVISIONAL, 'Returned' => self::RETURNED, 'Returned to Merchant' => self::RETURNED,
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
                'Pending' => self::WAITING, 'Pickup' => self::TRANSIT, 'In Transit' => self::TRANSIT,
                'Delivered' => self::DELIVERED,
                // Existing integration names these without documenting final merchant receipt: keep provisional.
                'Return' => self::PROVISIONAL, 'Return In Transit' => self::PROVISIONAL,
                'Cancelled' => self::CANCELLED,
            ],
        ];
    }

    public static function isProvider(mixed $v): bool
    {
        return $v === 'pathao' || $v === 'steadfast' || $v === 'redx';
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
                if (mb_strtolower($k) === mb_strtolower($raw)) {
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
