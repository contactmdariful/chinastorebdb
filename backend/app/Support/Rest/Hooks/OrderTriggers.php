<?php

namespace App\Support\Rest\Hooks;

use App\Support\Rest\RestError;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Ports of the Supabase triggers on public.orders and public.site_settings (definitions read Nov 2026):
 *   BEFORE INSERT  enforce_advance_payment, a_skip_incomplete_if_real_order, generate_order_number_trigger
 *   BEFORE UPDATE  auto_payment_on_delivery
 *   AFTER INSERT   orders_log_created, clear_incomplete_on_real_order, enqueue_order_sms_job
 *   AFTER UPDATE   orders_log_changes, enqueue_order_sms_job
 *   site_settings  sync_public_payment_settings
 */
final class OrderTriggers
{
    public const LOGGED_FIELDS = ['status', 'payment_status', 'packing_status', 'booking_status', 'pickup_status',
        'return_status', 'consignment_id', 'admin_notes'];

    private static bool $registered = false;

    public static function register(): void
    {
        if (self::$registered) {
            return; // hooks are static: register once per PHP process (tests boot the app many times)
        }
        self::$registered = true;
        WriteHooks::on('orders', 'beforeInsert', function (array &$row) {
            // Postgres fires BEFORE triggers in name order: a_skip_incomplete… runs before enforce_advance_payment.
            self::skipIncompleteIfRealOrder($row);
            self::validateAdvancePayment($row);
            if (($row['order_number'] ?? null) === null) {
                $row['order_number'] = self::nextOrderNumber();
            }
            // Orders typed in by staff (not from the website checkout): the channel they picked, else "manual".
            if (empty($row['checkout_request_id']) && ($row['status'] ?? 'pending') !== 'abandoned') {
                $row = array_merge($row, \App\Support\Orders\OrderSource::manual($row['src_channel'] ?? null));
            }
        });
        WriteHooks::on('orders', 'beforeUpdate', function (array &$old, array &$changes) {
            // Local: stock leaves the warehouse on courier pickup; a cancel before that gives it back.
            \App\Support\Orders\OrderStock::beforeUpdate($old, $changes);
            $new = array_merge($old, $changes);
            if (($new['status'] ?? null) === 'delivered' && ($old['status'] ?? null) !== 'delivered') {
                $changes['payment_status'] = 'paid';
            }
            // The first time staff touch a new order (leave Pending, or a call / follow-up is recorded): the call timer stops.
            if (array_key_exists('first_contact_at', $old) && empty($old['first_contact_at']) && ! array_key_exists('first_contact_at', $changes)
                && ((($old['status'] ?? null) === 'pending' && ($new['status'] ?? null) !== 'pending') || array_key_exists('call_status', $changes) || array_key_exists('follow_up_at', $changes))) {
                $changes['first_contact_at'] = now('UTC')->format('Y-m-d H:i:s');
            }
            // Earnings are counted from the day the parcel is delivered (first time only).
            if (in_array($new['status'] ?? null, ['delivered', 'partial_delivered'], true) && empty($old['delivered_at']) && ! array_key_exists('delivered_at', $changes)
                && array_key_exists('delivered_at', $old)) {
                $changes['delivered_at'] = now('UTC')->format('Y-m-d H:i:s.u');
            }
        });
        WriteHooks::on('orders', 'afterInsert', function (array &$row) {
            self::event($row['id'], 'created', null, null, $row['status'] ?? 'pending', 'storefront', null);
            self::clearIncompleteOnRealOrder($row);
            if (($row['status'] ?? 'pending') === 'abandoned') {
                self::enqueueAbandonedSms($row['id'], $row['created_at'] ?? null);
            }
        });
        WriteHooks::on('orders', 'afterUpdate', function (array &$old, array &$changes) {
            $actor = Auth::id();
            foreach (self::LOGGED_FIELDS as $f) {
                if (! array_key_exists($f, $changes)) {
                    continue;
                }
                $o = $old[$f] ?? null;
                $n = $changes[$f];
                if ((string) $o !== (string) $n || ($o === null) !== ($n === null)) {
                    self::event($old['id'], $f.'_changed', $f, $o, $n, $actor ? 'admin' : 'system', $actor);
                }
            }
            if (($changes['status'] ?? null) === 'abandoned' && ($old['status'] ?? null) !== 'abandoned') {
                self::enqueueAbandonedSms($old['id'], $old['created_at'] ?? null);
            }
        });

        $syncGateway = function (array &$row) {
            if (($row['key'] ?? null) !== 'payment_gateway') {
                return;
            }
            $value = is_string($row['value'] ?? null) ? json_decode($row['value'], true) : ($row['value'] ?? []);
            $public = json_encode(['is_enabled' => $value['is_enabled'] ?? null, 'is_sandbox' => $value['is_sandbox'] ?? null]);
            DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => 'payment_gateway_public', 'value' => $public,
                'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]], ['key'], ['value', 'updated_at']);
        };
        // Each sold item keeps the product's purchase cost and packaging/other cost at the time of sale.
        WriteHooks::on('order_items', 'beforeInsert', function (array &$row) {
            // Products without sizes send size null; the column is NOT NULL with '' meaning "no size".
            if (array_key_exists('size', $row) && $row['size'] === null) {
                $row['size'] = '';
            }
            if (empty($row['product_id'])) {
                return;
            }
            $p = DB::table('products')->where('id', $row['product_id'])->first(['cost_price', 'extra_cost', 'compare_price']);
            if ($p) {
                $row['cost_price'] = $row['cost_price'] ?? $p->cost_price;
                $row['extra_cost'] = $row['extra_cost'] ?? $p->extra_cost;
                // Regular price for the invoice ("regular ৳3,500, offer ৳2,999"), kept as it was at order time.
                if (! array_key_exists('regular_price', $row) && $p->compare_price !== null
                    && (float) $p->compare_price > (float) ($row['product_price'] ?? 0)) {
                    $row['regular_price'] = $p->compare_price;
                }
            }
        });
        // A review is from a verified buyer when its phone has a delivered order containing the product.
        WriteHooks::on('product_reviews', 'beforeInsert', function (array &$row) {
            $row['is_verified'] = self::isVerifiedBuyer((string) ($row['customer_phone'] ?? ''), (string) ($row['product_id'] ?? ''));
        });
        WriteHooks::on('product_reviews', 'beforeUpdate', function (array &$old, array &$changes) {
            if (array_key_exists('customer_phone', $changes) || array_key_exists('product_id', $changes) || array_key_exists('is_verified', $changes)) {
                $changes['is_verified'] = self::isVerifiedBuyer((string) ($changes['customer_phone'] ?? $old['customer_phone'] ?? ''),
                    (string) ($changes['product_id'] ?? $old['product_id'] ?? ''));
            }
        });
        WriteHooks::on('site_settings', 'afterInsert', $syncGateway);
        WriteHooks::on('site_settings', 'afterUpdate', function (array &$old, array &$changes) use ($syncGateway) {
            $row = array_merge($old, $changes);
            $syncGateway($row);
        });
    }

    private static function validateAdvancePayment(array $row): void
    {
        if (! empty($row['requires_advance_payment']) && ($row['advance_payment_status'] ?? 'not_required') === 'not_required') {
            throw new RestError(400, 'P0001', 'Advance payment is required but status is not_required. Payment must be completed first.');
        }
    }

    /** A real order (not incomplete/cancelled) from the same phone or device in the last 24 h: drop the late draft. */
    private static function skipIncompleteIfRealOrder(array $row): void
    {
        if (($row['status'] ?? 'pending') !== 'abandoned') {
            return;
        }
        $exists = DB::table('orders')->where('is_deleted', 0)->whereNotIn('status', ['abandoned', 'cancelled'])
            ->where('created_at', '>=', now('UTC')->subDay()->format('Y-m-d H:i:s.u'))
            ->where(function ($q) use ($row) {
                $q->where('customer_phone', $row['customer_phone'] ?? '');
                if (! empty($row['device_id'])) {
                    $q->orWhere('device_id', $row['device_id']);
                }
            })->exists();
        if ($exists) {
            throw new SkipRow;
        }
    }

    /** Same rule as generate_order_number(): highest numeric order number + 1, 2-digit padding below 10. */
    public static function nextOrderNumber(): string
    {
        DB::table('sequences')->insertOrIgnore(['name' => 'order_number', 'value' => 0]);
        $seq = (int) DB::table('sequences')->where('name', 'order_number')->lockForUpdate()->value('value');
        $max = (int) DB::table('orders')->whereRaw("order_number REGEXP '^[0-9]+$'")->max(DB::raw('CAST(order_number AS UNSIGNED)'));
        $next = max($seq, $max) + 1;
        DB::table('sequences')->where('name', 'order_number')->update(['value' => $next]);

        return $next < 10 ? str_pad((string) $next, 2, '0', STR_PAD_LEFT) : (string) $next;
    }

    private static function clearIncompleteOnRealOrder(array $row): void
    {
        if (($row['status'] ?? 'pending') === 'abandoned') {
            return;
        }
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        DB::table('orders')->where('customer_phone', $row['customer_phone'])->where('status', 'abandoned')
            ->where('is_deleted', 0)->where('id', '!=', $row['id'])
            ->update(['is_deleted' => 1, 'deleted_at' => $now, 'updated_at' => $now]);
        DB::table('abandoned_checkouts')->where('customer_phone', $row['customer_phone'])->where('status', 'pending')
            ->update(['status' => 'converted', 'recovered' => 1, 'updated_at' => $now]);
    }

    /** enqueue_order_sms_job: the delayed "incomplete order" SMS, due 5 minutes after the draft was created. */
    private static function enqueueAbandonedSms(string $orderId, ?string $createdAt): void
    {
        $due = ($createdAt ? \Carbon\CarbonImmutable::parse($createdAt, 'UTC') : now('UTC'))->addMinutes(5)->format('Y-m-d H:i:s.u');
        DB::table('order_sms_jobs')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'order_id' => $orderId, 'order_status' => 'abandoned', 'due_at' => $due,
        ]);
    }

    public static function event(string $orderId, string $type, ?string $field, mixed $old, mixed $new, string $source, ?string $actor, ?array $details = null): void
    {
        DB::table('order_events')->insert([
            'id' => (string) Str::uuid(), 'order_id' => $orderId, 'event_type' => $type, 'field' => $field,
            'old_value' => $old === null ? null : (string) $old, 'new_value' => $new === null ? null : (string) $new,
            'source' => $source, 'actor_id' => $actor, 'details' => $details === null ? null : json_encode($details),
            'created_at' => now('UTC')->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** Same 11-digit local number (01XXXXXXXXX) on a delivered / partly delivered order of this product. */
    public static function isVerifiedBuyer(string $phone, string $productId): bool
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        $local = strlen($digits) >= 10 ? '0'.substr($digits, -10) : '';
        if ($local === '' || $productId === '') {
            return false;
        }

        return DB::table('orders as o')->join('order_items as oi', 'oi.order_id', '=', 'o.id')
            ->where('oi.product_id', $productId)->whereIn('o.status', ['delivered', 'partial_delivered'])->where('o.is_deleted', false)
            ->where(fn ($q) => $q->where('o.customer_phone', 'like', '%'.substr($local, 1)))
            ->exists();
    }
}
