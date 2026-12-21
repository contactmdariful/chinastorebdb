<?php

namespace App\Support\Orders;

use Illuminate\Support\Facades\DB;

/**
 * One place for delivery charges (Admin → Settings → shipping_rates):
 *   { inside_dhaka: 80, outside_dhaka: 130, free_delivery_enabled: true }
 * Free delivery applies only while free_delivery_enabled is on AND every product in the order is marked
 * free shipping. Turning it off charges the zone rate on every new order (checkout, invoice, SMS and the
 * Meta value all come from the order's saved shipping_cost).
 */
final class Shipping
{
    public const DEFAULT_INSIDE_DHAKA = 80;

    public const DEFAULT_OUTSIDE_DHAKA = 130;

    /** @return array{inside_dhaka: float, outside_dhaka: float, free_delivery_enabled: bool} */
    public static function settings(): array
    {
        $raw = json_decode((string) DB::table('site_settings')->where('key', 'shipping_rates')->value('value'), true);
        $raw = is_array($raw) ? $raw : [];
        $rate = fn (string $k, int $d) => isset($raw[$k]) && is_numeric($raw[$k]) && (float) $raw[$k] >= 0 ? (float) $raw[$k] : (float) $d;

        return [
            'inside_dhaka' => $rate('inside_dhaka', self::DEFAULT_INSIDE_DHAKA),
            'outside_dhaka' => $rate('outside_dhaka', self::DEFAULT_OUTSIDE_DHAKA),
            'free_delivery_enabled' => ($raw['free_delivery_enabled'] ?? true) !== false,
        ];
    }

    public static function freeDeliveryEnabled(): bool
    {
        return self::settings()['free_delivery_enabled'];
    }

    /** Zone rate in taka. */
    public static function rate(string $zone): float
    {
        $s = self::settings();

        return $zone === 'inside_dhaka' ? $s['inside_dhaka'] : $s['outside_dhaka'];
    }

    /** Every listed product ships free (and free delivery is switched on). */
    public static function allFree(array $productIds): bool
    {
        foreach ($productIds as $id) {
            if (! is_string($id) || $id === '') {
                return false; // an item without a known product is never free
            }
        }
        $ids = array_values(array_unique($productIds));
        if ($ids === [] || ! self::freeDeliveryEnabled()) {
            return false;
        }
        $free = DB::table('products')->whereIn('id', $ids)->where('free_shipping', 1)->count();

        return $free === count($ids);
    }
}
