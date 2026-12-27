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

    /** 01712345678 / +8801712345678 → 8801712345678 (the form orders.customer_phone uses). */
    public static function normalizePhone(?string $phone): string
    {
        $d = preg_replace('/[^0-9]/', '', (string) $phone) ?? '';
        if ($d === '') {
            return '';
        }
        if (str_starts_with($d, '0')) {
            return '880'.substr($d, 1);
        }

        return str_starts_with($d, '880') ? $d : '880'.$d;
    }

    /**
     * @param ?string $phone the buyer's phone, when known: coupons with customer rules (first order, per customer, personal)
     *                       cannot be checked without it, so they are not offered until it is entered
     * @return array{ok: bool, coupon: ?object, discount_paisa: int, message: string, needs_phone?: bool, customer_rule?: bool}
     */
    public static function quote(?string $code, int $subtotalPaisa, bool $lock = false, ?string $phone = null): array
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
        $rule = self::customerRule($c, self::normalizePhone($phone));
        if ($rule !== null) {
            return $no($rule) + ['needs_phone' => $rule === self::NEEDS_PHONE, 'customer_rule' => true];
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

    private const NEEDS_PHONE = 'ফোন নম্বর দিলে কুপনটি যাচাই হবে';

    /** The message why this buyer cannot use the coupon, or null when they can. */
    private static function customerRule(object $c, string $phone): ?string
    {
        $limited = $c->customer_phone !== null || (bool) $c->first_order_only || $c->per_customer_limit !== null;
        if (! $limited) {
            return null;
        }
        if ($phone === '') {
            return self::NEEDS_PHONE;
        }
        if ($c->customer_phone !== null && $c->customer_phone !== $phone) {
            return 'এই কুপনটি অন্য গ্রাহকের জন্য';
        }
        if ($c->first_order_only && DB::table('orders')->where('customer_phone', $phone)->where('is_deleted', 0)->whereNotIn('status', ['abandoned', 'cancelled'])->exists()) {
            return 'কুপনটি শুধু প্রথম অর্ডারে প্রযোজ্য';
        }
        if ($c->per_customer_limit !== null && DB::table('coupon_uses')->where('coupon_id', $c->id)->where('phone', $phone)->count() >= (int) $c->per_customer_limit) {
            return 'আপনি এই কুপনটি আগেই ব্যবহার করেছেন';
        }

        return null;
    }

    public static function recordUse(string $couponId, string $orderId, string $phone): void
    {
        DB::table('coupon_uses')->insertOrIgnore(['id' => (string) \Illuminate\Support\Str::uuid(), 'coupon_id' => $couponId, 'order_id' => $orderId,
            'phone' => self::normalizePhone($phone), 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
    }
}
