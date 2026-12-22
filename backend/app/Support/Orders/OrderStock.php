<?php

namespace App\Support\Orders;

use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

/**
 * Stock leaves the warehouse only when the parcel is shipped, and comes back only when we receive it.
 *
 * product_variants.stock is what can still be sold: a new order reserves its units there so nothing is oversold, but
 * the warehouse count (stock + reserved, see Inventory) does not move until:
 *   - Shipped / Partial Delivered / Delivered / Returned → stock_out_at, the units have left;
 *   - cancelled or moved to Trash before that → the reservation is freed, stock_released_at.
 * After a parcel went out, cancel or return changes nothing until staff press Return Received.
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

    /**
     * orders BEFORE UPDATE. Mark out on shipping; free the reservation on a cancel or a move to Trash before that;
     * reserve again when such an order comes back.
     */
    public static function beforeUpdate(array $old, array &$changes): void
    {
        $status = array_key_exists('status', $changes) ? $changes['status'] : ($old['status'] ?? null);
        $moved = $status !== ($old['status'] ?? null);
        $trash = array_key_exists('is_deleted', $changes) ? (bool) $changes['is_deleted'] : null;
        $wasTrash = (bool) ($old['is_deleted'] ?? false);
        if (! array_key_exists('stock_out_at', $old) || ! array_key_exists('stock_released_at', $old)) {
            return;
        }
        // A delivered parcel is sold: its goods never come back into stock.
        if ($moved && ($old['status'] ?? null) === 'delivered' && $status === 'returned') {
            throw new \App\Support\Rest\RestError(400, 'P0001', 'A delivered order cannot be marked Returned');
        }
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        $id = (string) ($old['id'] ?? '');

        // Back from Cancelled or Trash: the units are needed again.
        $revived = ($moved && ($old['status'] ?? null) === 'cancelled') || ($trash === false && $wasTrash);
        if ($revived && ! empty($old['stock_released_at']) && ! in_array($status, ['cancelled', 'abandoned'], true)) {
            // Staff restoring from Trash is refused when the stock is gone; a courier's word (parcel moving) is not.
            if ($trash === false && $wasTrash && ($short = self::shortage($id)) !== null) {
                throw new \App\Support\Rest\RestError(400, 'P0001', "Not enough stock to restore this order: $short");
            }
            self::reserve($id);
            $changes['stock_released_at'] = null;
            $old['stock_released_at'] = null;
        }
        // Marked shipped by mistake and put back before the warehouse: it is only reserved again.
        if ($moved && ! empty($old['stock_out_at']) && in_array($status, ['pending', 'confirmed'], true)) {
            foreach (self::lines($id) as [$v, $item, $qty, $onHand, $done]) {
                Inventory::log($v->id, $item->product_id, $onHand + $done, $onHand + $done + $qty, 'shipment_undone', self::label($id), Auth::id());
            }
            $changes['stock_out_at'] = null;

            return;
        }
        if (! self::isHeld($old)) {
            return;
        }
        if ($moved && in_array($status, self::OUT, true)) {
            foreach (self::lines($id) as [$v, $item, $qty, $onHand, $done]) {
                Inventory::log($v->id, $item->product_id, $onHand - $done, $onHand - $done - $qty, 'shipped', self::label($id), Auth::id());
            }
            $changes['stock_out_at'] = $now;
        } elseif ($moved && $status === 'cancelled') {
            self::release($id);
            $changes['stock_released_at'] = $now;
        } elseif ($trash === true && ! $wasTrash && empty($old['consignment_id']) && in_array($status, ['pending', 'confirmed'], true)
            && ! in_array($old['booking_status'] ?? null, ['booking', 'booked', 'uncertain'], true)) {
            self::release($id);
            $changes['stock_released_at'] = $now;
        }
    }

    private static function label(string $orderId): ?string
    {
        $number = DB::table('orders')->where('id', $orderId)->value('order_number');

        return $number ? "Order #$number" : null;
    }

    /**
     * Each item with its stock row and the warehouse count of that row right now (locked), one line per item.
     *
     * @return list<array{0: object, 1: object, 2: int, 3: int, 4: int}> item, quantity, count, already moved
     */
    private static function lines(string $orderId): array
    {
        $held = self::heldByVariant();
        $out = [];
        $moved = []; // two lines of one variant: the second starts where the first ended
        foreach (DB::table('order_items')->where('order_id', $orderId)->get() as $item) {
            $v = self::variantFor($item, true);
            if ($v && (int) $item->quantity > 0) {
                $out[] = [$v, $item, (int) $item->quantity, (int) $v->stock + ($held[$v->id] ?? 0), $moved[$v->id] ?? 0];
                $moved[$v->id] = ($moved[$v->id] ?? 0) + (int) $item->quantity;
            }
        }

        return $out;
    }

    /** The first item (locked) that cannot be covered by the sellable stock, as text; null when all can. */
    public static function shortage(string $orderId): ?string
    {
        $need = [];
        foreach (DB::table('order_items')->where('order_id', $orderId)->get() as $item) {
            if ($v = self::variantFor($item, true)) {
                $need[$v->id] = ($need[$v->id] ?? 0) + max(0, (int) $item->quantity);
                if ((int) $v->stock < $need[$v->id]) {
                    return "only {$v->stock} in stock for {$item->product_name}";
                }
            }
        }

        return null;
    }

    /** Take an order's quantities off the sellable count again. May go below zero: then more is promised than exists. */
    public static function reserve(string $orderId): void
    {
        $changed = false;
        foreach (DB::table('order_items')->where('order_id', $orderId)->get() as $item) {
            if (($v = self::variantFor($item, true)) && (int) $item->quantity > 0) {
                DB::table('product_variants')->where('id', $v->id)->decrement('stock', (int) $item->quantity);
                $changed = true;
            }
        }
        if ($changed) {
            WriteHooks::afterWrite('product_variants');
        }
    }

    /**
     * Free an order's reservation (caller checked isHeld, inside a transaction). The warehouse count does not change,
     * so nothing goes into the stock history. Returns units.
     */
    public static function release(string $orderId): int
    {
        $units = 0;
        foreach (DB::table('order_items')->where('order_id', $orderId)->get() as $item) {
            $v = self::variantFor($item, true);
            $qty = max(0, (int) $item->quantity);
            if ($v && $qty > 0) {
                DB::table('product_variants')->where('id', $v->id)->increment('stock', $qty);
                $units += $qty;
            }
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
     * Units reserved per variant by orders that have not gone out yet. @return array<string, int> variant id → units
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
}
