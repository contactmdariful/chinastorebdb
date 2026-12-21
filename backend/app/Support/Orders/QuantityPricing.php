<?php

namespace App\Support\Orders;

/**
 * "Buy more, pay less per item": products.quantity_tiers = [{"qty":2,"price":2799}, {"qty":3,"price":2699}].
 * The unit price for a line is the price of the largest tier whose qty is at most the line's quantity, and
 * only when it is lower than the normal price. Same rule as frontend/src/lib/quantityTiers.ts.
 */
final class QuantityPricing
{
    /** @return list<array{qty:int, price:float}> valid tiers, smallest quantity first */
    public static function tiers(mixed $raw): array
    {
        if (is_string($raw)) {
            $raw = json_decode($raw, true);
        }
        if (! is_array($raw)) {
            return [];
        }
        $out = [];
        foreach ($raw as $t) {
            $qty = is_array($t) && is_numeric($t['qty'] ?? null) ? (int) $t['qty'] : 0;
            $price = is_array($t) && is_numeric($t['price'] ?? null) ? round((float) $t['price'], 2) : 0.0;
            if ($qty >= 2 && $qty <= 100 && $price > 0) {
                $out[$qty] = ['qty' => $qty, 'price' => $price];
            }
        }
        ksort($out);

        return array_values($out);
    }

    /** Unit price in paisa for $qty items. */
    public static function unitPaisa(int $basePaisa, mixed $rawTiers, int $qty): int
    {
        $unit = $basePaisa;
        foreach (self::tiers($rawTiers) as $t) {
            $p = (int) round($t['price'] * 100);
            if ($qty >= $t['qty'] && $p < $unit) {
                $unit = $p;
            }
        }

        return $unit;
    }
}
