<?php

namespace App\Support\Courier;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Fills the courier-rating cache (fraud_check_cache) on the server, so the admin order list shows a customer's
 * rating without anyone pressing refresh. New orders were already warmed at placement; this adds incomplete
 * orders (first capture of a phone) and a small sweep for recent orders whose phone never got a rating
 * (provider was down, manual orders). Each phone is tried at most once every 6 hours: no loops, no bursts.
 */
final class RatingWarmup
{
    public static function warm(string $phone): void
    {
        try {
            $normalized = CourierHistory::normalizePhone($phone);
        } catch (\Throwable) {
            return;
        }
        if (! Cache::add('courier-warm:'.$normalized, true, now()->addHours(6))) {
            return;
        }
        CourierHistory::handle(['phone' => $phone]);
    }

    /** Scheduler: recent pending / incomplete orders whose phone has no rating at all yet, a few per run. */
    public static function sweep(int $limit = 10): int
    {
        $phones = DB::table('orders')->where('is_deleted', 0)->whereIn('status', ['abandoned', 'pending'])
            ->where('created_at', '>=', now('UTC')->subDays(3)->format('Y-m-d H:i:s.u'))
            ->orderByDesc('created_at')->limit(300)->pluck('customer_phone')
            ->filter(fn ($p) => is_string($p) && strlen(preg_replace('/\D/', '', $p)) >= 10)
            ->mapWithKeys(fn ($p) => [CourierHistory::normalizePhone($p) => $p]);
        if ($phones->isEmpty()) {
            return 0;
        }
        $known = DB::table('fraud_check_cache')->whereIn('phone', $phones->keys()->all())->pluck('phone')->all();
        $missing = $phones->except($known)->filter(fn ($p, $n) => ! Cache::has('courier-warm:'.$n))->take($limit);
        foreach ($missing as $p) {
            self::warm((string) $p);
        }

        return $missing->count();
    }
}
