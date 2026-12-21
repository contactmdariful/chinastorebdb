<?php

namespace App\Support\Orders;

use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Stock is counted as gone from the warehouse only when the courier picks the parcel up.
 *
 * An order takes its quantity off product_variants.stock when it is placed, so `stock` is what can still be sold and
 * nothing is oversold. That quantity stays "held" for the order (still on the shelf) until:
 *   - the order reaches Shipped / Partial Delivered / Delivered / Returned → stock_out_at (left the warehouse);
 *   - the order is cancelled, or deleted for good, before that → the quantity goes back to stock, stock_released_at.
 * A cancel after the parcel went out changes nothing here: the parcel comes back through receive-return, which
 * puts good items back once.
 */
final class OrderStock
{
    /** Statuses that mean the courier has the parcel (or had it). */
    public const OUT = ['shipped', 'partial_delivered', 'delivered', 'returned'];

    /** The order still holds stock that is physically in the warehouse. Unknown shape → false (never act on a guess). */
    public static function isHeld(array $o): bool
    {
        if (! array_key_exists('stock_out_at', $o) || ! array_key_exists('stock_released_at', $o)) {
            return false;
        }

        return ($o['status'] ?? null) !== 'abandoned' && empty($o['stock_out_at']) && empty($o['stock_released_at'])
            && ! in_array($o['status'] ?? null, self::OUT, true);
    }

    /** orders BEFORE UPDATE: mark out on pickup; give held stock back on a cancel before pickup. */
    public static function beforeUpdate(array $old, array &$changes): void
    {
        if (! array_key_exists('status', $changes) || $changes['status'] === ($old['status'] ?? null) || ! self::isHeld($old)) {
            return;
        }
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        if (in_array($changes['status'], self::OUT, true)) {
            $changes['stock_out_at'] = $now;
        } elseif ($changes['status'] === 'cancelled') {
            self::release((string) $old['id'], 'order_cancelled');
            $changes['stock_released_at'] = $now;
        }
    }

    /** Put an order's held quantities back on its variants (caller checked isHeld, inside a transaction). Returns units. */
    public static function release(string $orderId, string $reason, ?string $actorId = null): int
    {
        $number = DB::table('orders')->where('id', $orderId)->value('order_number');
        $units = 0;
        foreach (DB::table('order_items')->where('order_id', $orderId)->get() as $item) {
            $v = self::variantFor($item, true);
            $qty = max(0, (int) $item->quantity);
            if (! $v || $qty === 0) {
                continue;
            }
            DB::table('stock_adjustments')->insert(['id' => (string) Str::uuid(), 'variant_id' => $v->id, 'product_id' => $item->product_id,
                'size' => $item->size !== '' ? $item->size : null, 'previous_stock' => (int) $v->stock, 'new_stock' => (int) $v->stock + $qty,
                'adjustment' => $qty, 'reason' => $reason, 'notes' => $number ? "Order #$number" : null, 'adjusted_by' => $actorId,
                'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
            DB::table('product_variants')->where('id', $v->id)->increment('stock', $qty);
            $units += $qty;
        }
        if ($units > 0) {
            WriteHooks::afterWrite('product_variants'); // stock changed: bump the storefront revision
        }

        return $units;
    }

    /**
     * Stock row an order item draws from: the size/colour match, else the product's plain variant.
     * Same rule the order item editors use, so the quantity goes back where it was taken from.
     */
    public static function variantFor(object $item, bool $lock = false): ?object
    {
        $color = $item->color ?: null;
        $size = (string) ($item->size ?? '');

        return DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')
            ->where('pv.product_id', $item->product_id)
            ->where(fn ($q) => $q->whereNull('pv.color_id')->when($color !== null, fn ($q) => $q->orWhereRaw('lower(c.name) = lower(?)', [$color])))
            ->where(fn ($q) => $size === '' ? $q : $q->where('s.name', $size)->orWhereNull('pv.size_id'))
            ->when($color !== null, fn ($q) => $q->orderByRaw('lower(c.name) = lower(?) desc', [$color]))
            ->orderBy('pv.created_at')->when($lock, fn ($q) => $q->lockForUpdate())->first(['pv.id', 'pv.stock']);
    }

    /**
     * Units held per variant by orders that have not gone out yet (Trash included: a trashed order still holds
     * its stock until it is cancelled or deleted for good). @return array<string, int> variant id → units
     */
    public static function heldByVariant(): array
    {
        $out = [];
        $items = DB::table('order_items as oi')->join('orders as o', 'o.id', '=', 'oi.order_id')
            ->whereNotIn('o.status', ['abandoned', 'cancelled', ...self::OUT])
            ->whereNull('o.stock_out_at')->whereNull('o.stock_released_at')
            ->get(['oi.product_id', 'oi.size', 'oi.color', 'oi.quantity']);
        foreach ($items as $item) {
            $v = self::variantFor($item);
            if ($v) {
                $out[$v->id] = ($out[$v->id] ?? 0) + max(0, (int) $item->quantity);
            }
        }

        return $out;
    }

    /**
     * Why an order in Trash may not be deleted for good, or null when it may.
     * Kept for the books: anything the courier picked up (even if it later came back or was cancelled),
     * anything with money on it. A booked parcel must be cancelled first (with the courier too).
     */
    public static function purgeBlock(array $o, bool $wentOutBefore, bool $hasPayments): ?string
    {
        if (empty($o['is_deleted'])) {
            return 'not_in_trash';
        }
        if (! empty($o['stock_out_at']) || in_array($o['status'] ?? null, self::OUT, true) || $wentOutBefore) {
            return 'went_out';
        }
        if (in_array($o['booking_status'] ?? null, ['booking', 'uncertain'], true)) {
            return 'booking_unresolved';
        }
        if ((! empty($o['consignment_id']) || ($o['booking_status'] ?? null) === 'booked') && ($o['status'] ?? null) !== 'cancelled') {
            return 'cancel_first';
        }
        if (($o['advance_payment_status'] ?? null) === 'paid' || $hasPayments) {
            return 'has_payment';
        }

        return null;
    }

    /**
     * Partial delivery: Steadfast reports only the cash it collected, never which units stayed with the customer.
     * When the cash (plus any paid advance) is less than the price of even the cheapest unit, nothing was sold, the
     * money is only the delivery charge, so every unit is coming back. Anything else needs staff to say what came back.
     *
     * @param  iterable<object>  $items order_items rows (quantity, total)
     */
    public static function partialAllBack(object $order, iterable $items): bool
    {
        if ($order->cod_collected === null) {
            return false;
        }
        $paid = $order->advance_payment_status === 'paid' ? (float) ($order->advance_payment_amount ?? 0) : 0.0;
        $min = null;
        foreach ($items as $oi) {
            if ((int) $oi->quantity > 0) {
                $unit = (float) $oi->total / (int) $oi->quantity;
                $min = $min === null ? $unit : min($min, $unit);
            }
        }

        return $min !== null && (float) $order->cod_collected + $paid < $min;
    }
}
