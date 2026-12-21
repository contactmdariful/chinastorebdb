<?php

namespace App\Support\Orders;

use App\Support\Background;
use App\Support\Courier\CourierHistory;
use App\Support\Db\Rows;
use App\Support\Meta\MetaCapi;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use App\Support\Sms\OrderNotifier;

/**
 * What place-order starts after a successful new order (none of it delays or changes the order):
 *  1. order-status-notification for the new order (customer + admin SMS)   — _shared/orderNotification.ts
 *  2. the customer's courier rating (check-courier-history)                — _shared/courierRatingWarmup.ts
 *  3. the single server Meta OrderPlaced                                    — _shared/metaOrderDispatch.ts
 * Plus the pure helpers from _shared/metaCompatible.ts that place-order uses.
 *
 * Each effect is switched on in the PR that ports its function (docs/TODO.md, phase 4).
 */
final class OrderEffects
{
    /** The server sends the one OrderPlaced copy itself (meta-capi is ported). */
    public const META_SENDER_READY = true;

    /** @return bool metaServerOrderPlaced — the page skips its own server OrderPlaced when true. */
    public static function afterOrderPlaced(array $result, array $payload, string $phone, ?string $userAgent): bool
    {
        $isNew = ($result['success'] ?? null) === true && ($result['idempotent'] ?? null) === false && is_string($result['orderId'] ?? null);
        if ($isNew) {
            Background::run('PLACE_ORDER_E02', fn () => self::notifyCreated($result));
            if (strlen(preg_replace('/\D/', '', $phone)) >= 10) {
                Background::run('COURIER_RATING_WARMUP_E01', fn () => self::warmCourierRating($phone));
            }
        }
        if (! self::META_SENDER_READY) {
            return false;
        }
        $owned = self::orderPlacedServerOwned($result, $payload);
        if ($owned && ($result['idempotent'] ?? null) !== true) {
            Background::run('META_DISPATCH_E01', fn () => self::dispatchOrderPlaced($result, $payload, $userAgent));
        }

        return $owned;
    }

    /** dispatchCreatedOrder(): customer "order received" SMS + admin new-order alert. */
    private static function notifyCreated(array $result): void
    {
        [$status, $body] = OrderNotifier::handle(['order_id' => $result['orderId'], 'new_status' => 'pending', 'order_created' => true], true);
        $failed = $status < 200 || $status > 299 ? "Order notification failed ($status)"
            : (($body['success'] ?? null) === false ? 'Order notification was not accepted' : null);
        if ($failed !== null) {
            // Try again from the minute scheduler (zabely:process-order-sms: after 2, 4, 6… minutes, up to 5 tries).
            // Messages already sent are not sent twice (sms_logs). The order itself is never held up.
            self::retryCreatedSms($result['orderId']);
            throw new \RuntimeException($failed);
        }
    }

    private static function retryCreatedSms(string $orderId): void
    {
        try {
            DB::table('order_sms_jobs')->insertOrIgnore([
                'id' => (string) \Illuminate\Support\Str::uuid(), 'order_id' => $orderId, 'order_status' => 'pending', 'order_created' => true,
                'due_at' => now('UTC')->addMinutes(2)->format('Y-m-d H:i:s.u'), 'attempts' => 1,
            ]);
        } catch (\Throwable) {
            Log::error('ORDER_SMS_RETRY_E01');
        }
    }

    /** warmCourierRating(): fill the rating cache now so the admin list shows the rating at once. */
    private static function warmCourierRating(string $phone): void
    {
        CourierHistory::handle(['phone' => $phone]);
    }

    /**
     * dispatchOrderPlaced(): after commit, save the checkout snapshot (page URL, browser, click time) on the
     * order and send the single server OrderPlaced with the visitor's own identifiers.
     */
    private static function dispatchOrderPlaced(array $result, array $payload, ?string $userAgent): void
    {
        $context = self::record($payload['meta_context'] ?? null);
        $orderId = $result['orderId'];
        $snapshot = self::checkoutSnapshot($payload, $userAgent);
        // The page was already told the server owns this copy, so a failed snapshot never cancels the send.
        try {
            if ($snapshot !== []) {
                Rows::update('orders', fn ($q) => $q->where('id', $orderId)->whereNull('meta_checkout_url'), $snapshot);
            }
        } catch (\Throwable) {
            Log::error('META_SNAPSHOT_E01');
        }
        // The place in the address (district, upazila/thana, postcode), saved on the order for Purchase and the
        // order page, and sent with this OrderPlaced (ct / st / zp, hashed by meta-capi).
        $matching = self::record($context['matching_fields'] ?? null);
        try {
            $o = DB::table('orders')->where('id', $orderId)->first(['customer_address', 'shipping_zone', 'geo_source']);
            $geo = \App\Support\Geo\BdAddress::parse($o?->customer_address, $o?->shipping_zone);
            if ($o && $o->geo_source !== 'admin' && $geo['district'] !== null) {
                DB::table('orders')->where('id', $orderId)->update(['geo_division' => $geo['division'], 'geo_district' => $geo['district'],
                    'geo_upazila' => $geo['area'], 'geo_postcode' => $geo['postcode'], 'geo_confidence' => $geo['confidence'], 'geo_source' => 'dict']);
            }
            if ($matching !== [] && $geo['district'] !== null) {
                $matching['ct'] = $geo['district'];
                $matching['st'] = $geo['division'];
                if ($geo['postcode'] !== null) {
                    $matching['zp'] = $geo['postcode'];
                }
            }
        } catch (\Throwable) {
            Log::error('ORDER_GEO_E01');
        }
        $visitor = [];
        foreach (['fbp', 'fbc'] as $k) {
            if ($v = self::browserId($context[$k] ?? null)) {
                $visitor[$k] = $v;
            }
        }
        // Same device identity as the page's Pixel/CFC and the later Purchase (hashed by meta-capi).
        if (is_string($context['external_id'] ?? null) && preg_match('/^[A-Za-z0-9_-]{8,200}$/', $context['external_id'])) {
            $visitor['external_id'] = $context['external_id'];
        }
        MetaCapi::send([
            'event_name' => 'OrderPlaced', 'event_id' => 'order_'.$orderId, 'event_time' => time(),
            'event_source_url' => $snapshot['meta_checkout_url'] ?? self::sourceUrl($context['event_source_url'] ?? null),
            'user_data' => $visitor, 'matching_fields' => $matching !== [] ? $matching : null,
            'custom_data' => ['value' => $result['total'], 'currency' => 'BDT', 'order_id' => $result['orderNumber']],
        ], null, null, $orderId);
    }

    /** True when this checkout request owns the single server OrderPlaced copy (same for its retry). */
    public static function orderPlacedServerOwned(?array $result, array $raw): bool
    {
        if (($result['success'] ?? null) !== true || ! is_string($result['orderId'] ?? null) || ! preg_match('/^[0-9a-f-]{36}$/i', $result['orderId'])) {
            return false;
        }

        return self::sourceUrl(self::record($raw['meta_context'] ?? null)['event_source_url'] ?? null) !== null;
    }

    // --- _shared/metaCompatible.ts ------------------------------------------------------------

    public static function record(mixed $value): array
    {
        return is_array($value) && ($value === [] || ! array_is_list($value)) ? $value : [];
    }

    /** text(): a non-blank string of at most $max UTF-16 units, trimmed. */
    public static function text(mixed $value, int $max = 1000): ?string
    {
        if (! is_string($value) || self::jsLength($value) > $max) {
            return null;
        }
        $t = preg_replace('/^[\s\x{FEFF}\x{A0}]+|[\s\x{FEFF}\x{A0}]+$/u', '', $value) ?? trim($value);

        return $t === '' ? null : $t;
    }

    /** fbp / fbc cookie: fb.1.<13-digit ms>.<id>, not in the future, younger than 90 days. */
    public static function browserId(mixed $value, ?int $nowMs = null): ?string
    {
        $nowMs ??= (int) floor(microtime(true) * 1000);
        $input = self::text($value, 550);
        if ($input === null || ! preg_match('/^fb\.[12]\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/', $input, $m)) {
            return null;
        }
        $at = (int) $m[1];

        return $at > 0 && $at <= $nowMs && $nowMs - $at < 90 * 86_400_000 ? $input : null;
    }

    /** https://chinastorebdb.com page URL without query/fragment, never admin/account/dashboard. */
    public static function sourceUrl(mixed $value): ?string
    {
        $raw = self::text($value, 2048) ?? '';
        $u = parse_url($raw);
        if ($u === false || ! isset($u['scheme'], $u['host'])) {
            return null;
        }
        $host = strtolower($u['host']);
        if (strtolower($u['scheme']) !== 'https' || ! in_array($host, ['chinastorebdb.com', 'www.chinastorebdb.com'], true)
            || isset($u['user']) || isset($u['pass']) || isset($u['port'])) {
            return null;
        }
        $path = $u['path'] ?? '/';
        if ($path === '') {
            $path = '/';
        }
        if (preg_match('#^/(admin|account|dashboard)(/|$)#', $path)) {
            return null;
        }

        // Keep only the ad's own tags (utm_*, fbclid) so Meta sees the landing URL; nothing a visitor typed.
        $query = '';
        if (isset($u['query'])) {
            parse_str($u['query'], $q);
            $keep = [];
            foreach ($q as $k => $v) {
                if (is_string($v) && (preg_match('/^utm_[a-z_]{1,20}$/', (string) $k) || $k === 'fbclid')) {
                    $keep[$k] = substr($v, 0, 500);
                }
            }
            $query = $keep ? '?'.http_build_query($keep, '', '&', PHP_QUERY_RFC3986) : '';
        }

        return 'https://'.$host.$path.$query;
    }

    /** checkoutSnapshot(): checkout page URL, browser user agent and ad-click time saved on the order. */
    public static function checkoutSnapshot(array $body, ?string $userAgent, ?int $nowMs = null): array
    {
        $nowMs ??= (int) floor(microtime(true) * 1000);
        $ctx = self::record($body['meta_context'] ?? null);
        $out = [];
        $url = self::sourceUrl(($ctx['event_source_url'] ?? null) ?: ($body['event_source_url'] ?? null));
        if ($url !== null) {
            $out['meta_checkout_url'] = $url;
        }
        if ($ip6 = \App\Support\Meta\MetaMatching::publicIpv6($ctx['client_ip_hint'] ?? null)) {
            $out['meta_client_ip'] = $ip6;
        }
        if ($userAgent !== null && self::text($userAgent, 2000) !== null) {
            $out['meta_client_user_agent'] = $userAgent;
        }
        $at = $ctx['click_observed_at'] ?? null;
        $at = is_int($at) || (is_float($at) && floor($at) === $at) || (is_string($at) && preg_match('/^\s*\d+\s*$/', $at)) ? (int) $at : null;
        if ($at !== null && $at > 0 && $at <= 9_007_199_254_740_991 && $at <= $nowMs && $nowMs - $at < 90 * 86_400_000) {
            $out['meta_click_time'] = gmdate('Y-m-d\TH:i:s', intdiv($at, 1000)).sprintf('.%03dZ', $at % 1000);
        }

        return $out;
    }

    private static function jsLength(string $s): int
    {
        return intdiv(strlen((string) mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }
}
