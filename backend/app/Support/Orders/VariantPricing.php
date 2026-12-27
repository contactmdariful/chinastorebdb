<?php

namespace App\Support\Orders;

use Illuminate\Support\Facades\DB;

/**
 * Which variant (size + colour) an order line draws from, and what one unit of it costs.
 *
 * A variant may carry its own price (packs: 1 kg / 500 g; shoes by size). NULL price = the product's price.
 * "Buy more, pay less" tiers are product-level prices, so they only apply when the variant has no price of its own.
 */
final class VariantPricing
{
    /**
     * The one rule for "which variant does this order line draw from": a variant must match the picked colour
     * (or have no colour) and the picked size (or have no size); an exact colour match wins, then an exact size
     * match, then the oldest row. Order placement, stock moves and the Inventory numbers all use it, so a quantity
     * goes back to the variant it was taken from.
     *
     * @return object{id:string,stock:int,price:?string,size_id:?string}|null
     */
    public static function find(string $productId, string $size, ?string $color, bool $lock = false): ?object
    {
        // The quick-add dialog and older orders send the placeholder "Default" when no size was chosen.
        $size = strcasecmp(trim($size), 'Default') === 0 ? '' : trim($size);

        $row = DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')
            ->where('pv.product_id', $productId)
            ->where(fn ($q) => $q->whereNull('pv.color_id')->when($color !== null, fn ($q) => $q->orWhereRaw('lower(c.name) = lower(?)', [$color])))
            ->where(fn ($q) => $size === '' ? $q : $q->where('s.name', $size)->orWhereNull('pv.size_id'))
            ->when($color !== null, fn ($q) => $q->orderByRaw('lower(c.name) = lower(?) desc', [$color]))
            ->when($size !== '', fn ($q) => $q->orderByRaw('(s.name = ?) desc', [$size]))
            ->orderBy('pv.created_at')->when($lock, fn ($q) => $q->lockForUpdate())
            ->first(['pv.id', 'pv.stock', 'pv.price', 'pv.size_id']);

        // A line that named no size (a landing page, an old cart) is not charged one pack's price: it keeps the product's price.
        if ($row && $size === '' && $row->size_id !== null) {
            $row->price = null;
        }

        return $row;
    }

    /** Unit price in paisa for $qty of a product, using the variant's own price when it has one. */
    public static function unitPaisa(object $product, ?object $variant, int $qty): int
    {
        if ($variant && $variant->price !== null && (float) $variant->price > 0) {
            return (int) round((float) $variant->price * 100);
        }

        return QuantityPricing::unitPaisa((int) round((float) $product->price * 100), $product->quantity_tiers ?? null, $qty);
    }
}
