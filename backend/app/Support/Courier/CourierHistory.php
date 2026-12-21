<?php

namespace App\Support\Courier;

use App\Support\Db\Rows;
use App\Support\Rest\Values;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Port of supabase/functions/check-courier-history: a customer's courier delivery record (bdcourier.com
 * first, then Pathao / RedX, then our own orders), cached 24 h (15 min for "no data") in fraud_check_cache.
 * Rating = delivered ÷ (delivered + cancelled) × 100, minus the customer's internal risk score.
 *
 * @return array{0: int, 1: array} HTTP status and JSON body, as the function answered.
 */
final class CourierHistory
{
    private const PROVIDER_TIMEOUT = 6;

    private const BDCOURIER_TIMEOUT = 12; // bdcourier aggregates many couriers and regularly needs 3-6 s

    public static function normalizePhone(string $phone): string
    {
        $p = preg_replace('/\D/', '', $phone);
        if (str_starts_with($p, '880')) {
            return $p;
        }

        return str_starts_with($p, '0') ? '880'.substr($p, 1) : '880'.$p;
    }

    /** formatPhoneForCourier(): 01XXXXXXXXX */
    public static function localPhone(string $phone): string
    {
        return '0'.substr(self::normalizePhone($phone), 3);
    }

    public static function handle(array $body): array
    {
        try {
            $phone = $body['phone'] ?? null;
            if (! $phone) {
                return [400, ['success' => false, 'message' => 'Phone number required']];
            }
            $phone = CourierApi::js($phone);
            $action = $body['action'] ?? null;
            $normalized = self::normalizePhone($phone);

            if (empty($body['skipCache']) && $action !== 'upsert') {
                if ($cached = self::cached($normalized)) {
                    return $cached;
                }
            }
            if ($action === 'upsert') {
                return self::upsert($normalized, $body);
            }

            return self::check($phone, $normalized);
        } catch (\Throwable $e) {
            Log::error('CHECK_COURIER_HISTORY_E10', ['error' => $e->getMessage()]);

            return [500, ['success' => false, 'message' => $e->getMessage() ?: 'Unknown error']];
        }
    }

    private static function cached(string $phone): ?array
    {
        $c = DB::table('fraud_check_cache')->where('phone', $phone)->where('expires_at', '>', now('UTC')->format('Y-m-d H:i:s.u'))
            ->first(['rating', 'total_deliveries', 'successful_deliveries', 'failed_deliveries', 'source', 'courier_data', 'is_fallback']);
        if (! $c) {
            return null;
        }
        $total = (int) ($c->total_deliveries ?? 0);
        $rating = $c->rating === null ? null : Values::number((string) $c->rating);

        // Self-heal legacy/bad cache entries: "new customer" without data used to be stored as ≥ 60.
        if ($c->source === 'new_customer' && $total === 0 && ! (int) $c->is_fallback && ($rating ?? 0) >= 60) {
            self::store($phone, ['rating' => 50, 'total_deliveries' => 0, 'successful_deliveries' => 0, 'failed_deliveries' => 0,
                'source' => 'new_customer', 'courier_data' => null, 'is_fallback' => true], 60);

            return [200, ['success' => true, 'rating' => 50, 'totalDeliveries' => 0, 'successfulDeliveries' => 0, 'failedDeliveries' => 0,
                'returnedDeliveries' => 0, 'source' => 'new_customer',
                'message' => 'Delivery history could not be verified. Using fallback rating.', 'cached' => true]];
        }

        $customer = self::customer($phone);
        $adjusted = $rating;
        if ($customer && (float) $customer->risk_score > 0) {
            $adjusted = max(0, $adjusted - Values::number((string) $customer->risk_score));
        }
        $courierData = $c->courier_data === null ? null : json_decode((string) $c->courier_data, true);
        $r = ['success' => true, 'rating' => $adjusted, 'totalDeliveries' => $c->total_deliveries === null ? null : (int) $c->total_deliveries,
            'successfulDeliveries' => $c->successful_deliveries === null ? null : (int) $c->successful_deliveries,
            'failedDeliveries' => $c->failed_deliveries === null ? null : (int) $c->failed_deliveries,
            'returnedDeliveries' => 0];
        if ($customer) {
            $r['customerId'] = $customer->id;
        }
        $r['source'] = $c->source;
        if ($courierData) {
            $r['courierData'] = $courierData;
        }
        if ($adjusted !== null && $adjusted < 60) {
            $r['message'] = 'Customer has poor delivery history. Recommend advance payment.';
        } elseif ($adjusted !== null && $adjusted < 80) {
            $r['message'] = 'Customer has moderate delivery history. Monitor closely.';
        }

        return [200, $r + ['cached' => true]];
    }

    private static function check(string $phone, string $normalized): array
    {
        $totalSuccess = 0;
        $totalCancel = 0;
        $totalDeliveries = 0;
        $hasData = false;
        $courierData = [];
        $lookupFailed = false;

        // Step 1: bdcourier.com (aggregated data from all couriers).
        $fc = json_decode((string) DB::table('site_settings')->where('key', 'fraud_check_config')->value('value'), true);
        $fc = is_array($fc) ? $fc : [];
        $key = ($fc['bdcourier_api_key'] ?? '') ?: '';
        $base = ($fc['bdcourier_base_url'] ?? '') ?: 'https://api.bdcourier.com';
        if (($fc['bdcourier_enabled'] ?? null) !== false && $key) {
            $bd = self::bdcourier((string) $key, $phone, (string) $base);
            if ($bd === 'error') {
                $lookupFailed = true;
            } elseif ($bd !== null && $bd['totalDeliveries'] > 0) {
                $hasData = true;
                ['totalSuccess' => $totalSuccess, 'totalCancel' => $totalCancel, 'totalDeliveries' => $totalDeliveries] = $bd;
                $courierData = $bd['courierData'];
            }
        }

        // Step 2: the couriers' own APIs.
        if (! $hasData) {
            $configs = [];
            foreach (DB::table('couriers')->where('is_active', 1)->get(['code', 'api_key', 'api_secret']) as $c) {
                $configs[strtolower($c->code)] = $c;
            }
            foreach (['pathao', 'redx'] as $code) {
                if (! isset($configs[$code])) {
                    continue;
                }
                $res = $code === 'pathao' ? self::pathao($configs[$code], $phone) : self::redx($configs[$code], $phone);
                if ($res && $res['total'] > 0) {
                    $hasData = true;
                    $totalSuccess += $res['success'];
                    $totalCancel += $res['cancel'];
                    $totalDeliveries += $res['total'];
                    $courierData[$code] = $res;
                }
            }
        }

        // Step 3: our own orders.
        $customer = self::customer($normalized);
        if (! $hasData) {
            $counts = DB::table('orders')->where('customer_phone', $normalized)->where('is_deleted', 0)
                ->whereIn('status', ['delivered', 'returned', 'cancelled'])->groupBy('status')->selectRaw('status, count(*) as n')->pluck('n', 'status');
            $delivered = (int) ($counts['delivered'] ?? 0);
            $returned = (int) ($counts['returned'] ?? 0);
            $cancelled = (int) ($counts['cancelled'] ?? 0);
            $totalSuccess = $delivered;
            $totalCancel = $cancelled + $returned;
            $totalDeliveries = $delivered + $returned + $cancelled;
            $hasData = $totalDeliveries > 0;
        }

        $rating = 0;
        $source = 'new_customer';
        $isFallback = ! $hasData;
        if ($hasData && $totalDeliveries > 0) {
            $rating = (int) floor($totalSuccess / $totalDeliveries * 100 + 0.5);
            $source = $courierData !== [] ? 'courier' : 'internal';
        }
        // A failed provider lookup must never overwrite a real cached rating or be stored as "new customer 0%".
        if ($lookupFailed && $isFallback) {
            return [200, ['success' => false, 'message' => 'Courier history service is not responding. Try again.']];
        }

        self::store($normalized, ['rating' => $rating, 'total_deliveries' => $totalDeliveries, 'successful_deliveries' => $totalSuccess,
            'failed_deliveries' => $totalCancel, 'source' => $source, 'courier_data' => $courierData !== [] ? $courierData : null,
            'is_fallback' => $isFallback], $isFallback ? 15 : 24 * 60);

        if ($customer && (float) $customer->risk_score > 0) {
            $rating = max(0, $rating - Values::number((string) $customer->risk_score));
        }
        $r = ['success' => true, 'rating' => $rating, 'totalDeliveries' => $totalDeliveries, 'successfulDeliveries' => $totalSuccess,
            'failedDeliveries' => $totalCancel, 'returnedDeliveries' => 0];
        if ($customer) {
            $r['customerId'] = $customer->id;
        }
        $r['source'] = $source;
        if ($courierData !== []) {
            $r['courierData'] = $courierData;
        }
        if ($rating < 60) {
            $r['message'] = 'Customer has poor delivery history. Recommend advance payment.';
        } elseif ($rating < 80) {
            $r['message'] = 'Customer has moderate delivery history. Monitor closely.';
        }

        return [200, $r];
    }

    /** "upsert": block list, order limit, then create or update the customer. Not used by the current site. */
    private static function upsert(string $phone, array $body): array
    {
        $device = $body['device_id'] ?? null;
        $name = $body['name'] ?? null;
        $address = $body['address'] ?? null;
        // Only a blocked phone number blocks (a device or IP block only marks the order; PlaceStorefrontOrder).
        $blocked = DB::table('blocked_entries')->where('type', 'phone')->where('value', $phone)->exists()
            || DB::table('customers')->where('phone', $phone)->where('is_blocked', 1)->exists();
        if ($blocked) {
            return [403, ['success' => false, 'error_code' => 'CUSTOMER_BLOCKED', 'message' => 'This customer is blocked.']];
        }

        if ($device) {
            $ol = json_decode((string) DB::table('site_settings')->where('key', 'order_limit_config')->value('value'), true);
            $ol = is_array($ol) && $ol !== [] ? $ol : ['is_enabled' => true, 'time_window_hours' => 24, 'max_orders' => 1];
            if (($ol['is_enabled'] ?? null) !== false) {
                $hours = ($ol['time_window_hours'] ?? 0) ?: 24;
                $max = ($ol['max_orders'] ?? 0) ?: 1;
                $cutoff = now('UTC')->subHours($hours)->format('Y-m-d H:i:s.u');
                foreach ([['customer_phone', $phone, ''], ['device_id', CourierApi::js($device), ' from this device']] as [$col, $val, $suffix]) {
                    $recent = DB::table('orders')->where($col, $val)->where('is_deleted', 0)->whereNotIn('status', ['cancelled', 'abandoned'])
                        ->where('created_at', '>=', $cutoff)->orderBy('created_at')->limit($max)->pluck('created_at');
                    if ($recent->count() >= $max) {
                        $retry = \Illuminate\Support\Carbon::parse($recent->first(), 'UTC')->addHours($hours)->format('Y-m-d\TH:i:s.v\Z');
                        // The original also upserted a reminder into order_limit_notifications with columns that
                        // do not exist there (customer_name, notify_at), so that write always failed and was only
                        // logged. Kept as a log line: no reminder row, exactly as on the live site.
                        Log::error($suffix === '' ? 'CHECK_COURIER_HISTORY_E08' : 'CHECK_COURIER_HISTORY_E09');

                        return [429, ['success' => false, 'error_code' => 'ORDER_COOLDOWN',
                            'message' => "Order limit reached within last $hours hours$suffix.", 'time_window_hours' => $hours,
                            'max_orders' => $max, 'earliest_retry_at' => $retry]];
                    }
                }
            }
        }

        $existing = DB::table('customers')->where('phone', $phone)->orderBy('created_at')->first(['id']);
        if ($existing) {
            $updates = array_filter(['name' => $name ?: null, 'address' => $address ?: null], fn ($v) => $v !== null);
            if ($updates !== []) {
                Rows::update('customers', ['id' => $existing->id], $updates);
            }

            return [200, ['success' => true, 'customerId' => $existing->id]];
        }
        try {
            $row = Rows::insert('customers', ['name' => $name ?: 'Customer', 'phone' => $phone, 'address' => $address ?: '', 'total_orders' => 1]);
        } catch (\Throwable $e) {
            return [500, ['success' => false, 'message' => $e->getMessage()]];
        }

        return [200, ['success' => true, 'customerId' => $row['id']]];
    }

    // --- providers -----------------------------------------------------------------------------------

    /** @return array{courierData: array, totalSuccess: int, totalCancel: int, totalDeliveries: int}|null|'error' */
    private static function bdcourier(string $apiKey, string $phone, string $base): array|string|null
    {
        try {
            $r = Http::timeout(self::BDCOURIER_TIMEOUT)->withToken($apiKey)->asJson()->post($base.'/courier-check', ['phone' => self::localPhone($phone)]);
            if (! $r->successful()) {
                Log::error('CHECK_COURIER_HISTORY_E01');

                return 'error';
            }
            $data = json_decode($r->body(), true, 512, JSON_THROW_ON_ERROR);
            if (($data['status'] ?? null) !== 'success' || empty($data['data']) || ! is_array($data['data'])) {
                return null;
            }
            $out = [];
            $s = $c = $t = 0;
            foreach ($data['data'] as $key => $obj) {
                if ($key === 'summary' || $key === 'phone' || ! $obj || ! is_array($obj)) {
                    continue;
                }
                $name = mb_strtolower(CourierApi::js(($obj['name'] ?? null) ?: $key));
                $success = self::parseInt($obj['success_parcel'] ?? $obj['success'] ?? $obj['delivered'] ?? 0);
                $cancel = self::parseInt($obj['cancelled_parcel'] ?? $obj['cancel'] ?? $obj['cancelled'] ?? 0);
                if ($success + $cancel > 0) {
                    $out[$name] = ['success' => $success, 'cancel' => $cancel, 'total' => $success + $cancel];
                    $s += $success;
                    $c += $cancel;
                    $t += $success + $cancel;
                }
            }

            return $t === 0 ? null : ['courierData' => $out, 'totalSuccess' => $s, 'totalCancel' => $c, 'totalDeliveries' => $t];
        } catch (\Throwable) {
            Log::error('CHECK_COURIER_HISTORY_E02');

            return 'error';
        }
    }

    private static function pathao(object $cfg, string $phone): ?array
    {
        if (! $cfg->api_key || ! $cfg->api_secret) {
            return null;
        }
        try {
            $t = Http::timeout(self::PROVIDER_TIMEOUT)->asJson()->post(CourierApi::PATHAO.'/aladdin/api/v1/issue-token',
                ['client_id' => $cfg->api_key, 'client_secret' => $cfg->api_secret, 'grant_type' => 'client_credentials']);
            if (! $t->successful()) {
                Log::error('CHECK_COURIER_HISTORY_E03');

                return null;
            }
            $token = json_decode($t->body(), true, 512, JSON_THROW_ON_ERROR)['access_token'] ?? null;
            $r = Http::timeout(self::PROVIDER_TIMEOUT)->withHeaders(['Authorization' => 'Bearer '.CourierApi::js($token), 'Accept' => 'application/json'])
                ->get(CourierApi::PATHAO.'/aladdin/api/v1/orders?phone='.rawurlencode(self::localPhone($phone)));
            if (! $r->successful()) {
                Log::error('CHECK_COURIER_HISTORY_E04');

                return null;
            }
            $list = json_decode($r->body(), true, 512, JSON_THROW_ON_ERROR)['data']['data'] ?? null;
            $success = $cancel = 0;
            foreach (is_array($list) && array_is_list($list) ? $list : [] as $o) {
                $st = mb_strtolower(CourierApi::js(($o['order_status'] ?? null) ?: ''));
                if ($st === 'delivered' || $st === 'completed') {
                    $success++;
                } elseif (in_array($st, ['cancelled', 'returned', 'hold'], true)) {
                    $cancel++;
                }
            }

            return ['success' => $success, 'cancel' => $cancel, 'total' => $success + $cancel];
        } catch (\Throwable) {
            Log::error('CHECK_COURIER_HISTORY_E05');

            return null;
        }
    }

    private static function redx(object $cfg, string $phone): ?array
    {
        if (! $cfg->api_key) {
            return null;
        }
        try {
            $r = Http::timeout(self::PROVIDER_TIMEOUT)->withHeaders(['API-ACCESS-TOKEN' => 'Bearer '.$cfg->api_key])
                ->get(CourierApi::REDX.'/fraud-check?phone='.rawurlencode(self::localPhone($phone)));
            if (! $r->successful()) {
                Log::error('CHECK_COURIER_HISTORY_E06');

                return null;
            }
            $d = json_decode($r->body(), true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($d) || (! array_key_exists('delivery', $d) && ! array_key_exists('success', $d))) {
                return null;
            }
            $ok = (($d['delivery'] ?? 0) ?: ($d['success'] ?? 0)) ?: 0;
            $bad = (($d['cancel'] ?? 0) ?: ($d['failed'] ?? 0)) ?: 0;

            return ['success' => $ok, 'cancel' => $bad, 'total' => $ok + $bad];
        } catch (\Throwable) {
            Log::error('CHECK_COURIER_HISTORY_E07');

            return null;
        }
    }

    // --- helpers -------------------------------------------------------------------------------------

    private static function customer(string $phone): ?object
    {
        return DB::table('customers')->where('phone', $phone)->orderBy('created_at')->first(['id', 'risk_score']);
    }

    /** fraud_check_cache upsert on phone. */
    private static function store(string $phone, array $values, int $minutes): void
    {
        $now = now('UTC');
        $row = $values + ['cached_at' => $now->format('Y-m-d H:i:s.u'), 'expires_at' => $now->copy()->addMinutes($minutes)->format('Y-m-d H:i:s.u'),
            'updated_at' => $now->format('Y-m-d H:i:s.u')];
        $row['courier_data'] = $row['courier_data'] === null ? null : json_encode($row['courier_data'], JSON_UNESCAPED_UNICODE);
        $row['is_fallback'] = (int) $row['is_fallback'];
        if (DB::table('fraud_check_cache')->where('phone', $phone)->exists()) {
            DB::table('fraud_check_cache')->where('phone', $phone)->update($row);
        } else {
            DB::table('fraud_check_cache')->insertOrIgnore(['id' => (string) Str::uuid(), 'phone' => $phone] + $row);
        }
    }

    /** JavaScript parseInt(String(x)) || 0 */
    private static function parseInt(mixed $v): int
    {
        $s = ltrim(CourierApi::js($v));

        return preg_match('/^[+-]?\d+/', $s, $m) ? (int) $m[0] : 0;
    }
}
