<?php

namespace App\Support\Orders;

use Illuminate\Support\Facades\DB;

/**
 * Coupons: percent or fixed taka off the items' subtotal (not the delivery charge), never more than the
 * subtotal or the coupon's maximum. Valid while active, inside its dates, under its use limit and above its
 * minimum subtotal. Codes are case-insensitive (stored upper case).
 */
final class Coupons
{
    public static function normalize(?string $code): string
    {
        return strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', (string) $code) ?? '');
    }

    /**
     * @return array{ok: bool, coupon: ?object, discount_paisa: int, message: string}
     */
    public static function quote(?string $code, int $subtotalPaisa, bool $lock = false): array
    {
        $code = self::normalize($code);
        $no = fn (string $m) => ['ok' => false, 'coupon' => null, 'discount_paisa' => 0, 'message' => $m];
        if ($code === '') {
            return $no('কুপন কোড নেই');
        }
        $q = DB::table('coupons')->where('code', $code);
        $c = ($lock ? $q->lockForUpdate() : $q)->first();
        $now = now('UTC')->format('Y-m-d H:i:s');
        if (! $c || ! $c->is_active || ($c->starts_at && $c->starts_at > $now) || ($c->ends_at && $c->ends_at < $now)) {
            return $no('কুপনটি এখন চালু নেই');
        }
        if ($c->usage_limit !== null && (int) $c->used_count >= (int) $c->usage_limit) {
            return $no('কুপনটির ব্যবহার শেষ');
        }
        if ($c->min_subtotal !== null && $subtotalPaisa < (int) round((float) $c->min_subtotal * 100)) {
            return $no('এই কুপনের জন্য কমপক্ষে ৳'.number_format((float) $c->min_subtotal).' এর পণ্য লাগবে');
        }
        $d = $c->discount_type === 'percent'
            ? (int) floor($subtotalPaisa * min(100.0, (float) $c->value) / 100 / 100) * 100 // whole taka
            : (int) round((float) $c->value * 100);
        if ($c->max_discount !== null) {
            $d = min($d, (int) round((float) $c->max_discount * 100));
        }
        $d = max(0, min($d, $subtotalPaisa));

        return ['ok' => $d > 0, 'coupon' => $c, 'discount_paisa' => $d, 'message' => $d > 0 ? 'ok' : 'কুপনটি এখন চালু নেই'];
    }
}
