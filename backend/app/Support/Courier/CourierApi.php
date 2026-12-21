<?php

namespace App\Support\Courier;

use Illuminate\Http\Client\Response as HttpResponse;
use Illuminate\Support\Facades\Http;

/**
 * Courier HTTP calls of supabase/functions/courier/index.ts: Pathao, Steadfast, RedX.
 * Same endpoints, headers, bodies and error messages. Failures throw \RuntimeException.
 */
final class CourierApi
{
    public const PATHAO = 'https://api-hermes.pathao.com';

    public const STEADFAST = 'https://portal.packzy.com/api/v1';

    public const REDX = 'https://openapi.redx.com.bd/v1.0.0-beta';

    /** 8801XXXXXXXXX / 881XXXXXXXXX → 01XXXXXXXXX; anything else stays digits only. */
    public static function normalizeBDPhone(string $phone): string
    {
        $c = preg_replace('/[^0-9]/', '', $phone);
        if (str_starts_with($c, '880') && strlen($c) === 13) {
            return '0'.substr($c, 3);
        }
        if (str_starts_with($c, '88') && strlen($c) === 13) {
            return '0'.substr($c, 2);
        }

        return $c;
    }

    // --- Pathao ------------------------------------------------------------------------------------

    public static function pathaoToken(string $clientId, string $clientSecret): mixed
    {
        $r = Http::asJson()->post(self::PATHAO.'/aladdin/api/v1/issue-token', [
            'client_id' => $clientId, 'client_secret' => $clientSecret, 'grant_type' => 'client_credentials',
        ]);
        if (! $r->successful()) {
            throw new \RuntimeException('Pathao auth failed: '.$r->body());
        }

        return self::data($r)['access_token'] ?? null;
    }

    public static function createPathao(array $config, array $req): array
    {
        if (! $config['api_key'] || ! $config['api_secret']) {
            throw new \RuntimeException('Pathao API credentials not configured');
        }
        $token = self::pathaoToken($config['api_key'], $config['api_secret']);
        $r = Http::withHeaders(['Authorization' => 'Bearer '.self::js($token), 'Accept' => 'application/json'])->asJson()
            ->post(self::PATHAO.'/aladdin/api/v1/orders', [
                'store_id' => self::or($req['store_id'] ?? null, ''),
                'merchant_order_id' => $req['order_id'] ?? null,
                'recipient_name' => $req['recipient_name'] ?? null,
                'recipient_phone' => self::normalizeBDPhone((string) ($req['recipient_phone'] ?? '')),
                'recipient_address' => $req['recipient_address'] ?? null,
                'recipient_city' => self::or($req['recipient_city'] ?? null, 1),
                'recipient_zone' => self::or($req['recipient_zone'] ?? null, 1),
                'recipient_area' => self::or($req['recipient_area'] ?? null, 1),
                'delivery_type' => 48,
                'item_type' => 2,
                'special_instruction' => self::or($req['special_instruction'] ?? null, ''),
                'item_quantity' => 1,
                'item_weight' => self::or($req['item_weight'] ?? null, 0.5),
                'amount_to_collect' => $req['amount_to_collect'] ?? null,
                'item_description' => self::or($req['item_description'] ?? null, 'ChinaStoreBD Items'),
            ]);
        if (! $r->successful()) {
            throw new \RuntimeException('Pathao order creation failed: '.$r->body());
        }
        $id = self::str(self::data($r)['data']['consignment_id'] ?? null);

        return ['consignment_id' => $id, 'tracking_code' => $id];
    }

    public static function trackPathao(array $config, string $consignmentId): array
    {
        if (! $config['api_key'] || ! $config['api_secret']) {
            throw new \RuntimeException('Pathao API credentials not configured');
        }
        $token = self::pathaoToken($config['api_key'], $config['api_secret']);
        $r = Http::withHeaders(['Authorization' => 'Bearer '.self::js($token), 'Accept' => 'application/json'])
            ->get(self::PATHAO.'/aladdin/api/v1/orders/'.$consignmentId);
        if (! $r->successful()) {
            throw new \RuntimeException('Pathao tracking failed: '.$r->body());
        }
        $data = self::data($r)['data'] ?? null;

        return ['status' => self::or(is_array($data) ? ($data['order_status'] ?? null) : null, 'unknown'), 'details' => $data];
    }

    // --- Steadfast ---------------------------------------------------------------------------------

    public static function createSteadfast(array $config, array $req): array
    {
        if (! $config['api_key'] || ! $config['api_secret']) {
            throw new \RuntimeException('Steadfast API credentials not configured');
        }
        $r = Http::withHeaders(['Api-Key' => $config['api_key'], 'Secret-Key' => $config['api_secret']])->asJson()
            ->post(self::STEADFAST.'/create_order', [
                'invoice' => $req['order_id'] ?? null,
                'recipient_name' => $req['recipient_name'] ?? null,
                'recipient_phone' => self::normalizeBDPhone((string) ($req['recipient_phone'] ?? '')),
                'recipient_address' => $req['recipient_address'] ?? null,
                'cod_amount' => $req['amount_to_collect'] ?? null,
                'note' => self::or($req['special_instruction'] ?? null, ''),
            ]);
        if (! $r->successful()) {
            throw new \RuntimeException(self::isHtml($r)
                ? 'Steadfast server error (HTTP '.$r->status().'). সার্ভার সাময়িকভাবে অনুপলব্ধ — কিছুক্ষণ পরে আবার চেষ্টা করুন।'
                : 'Steadfast order creation failed: '.$r->body());
        }
        $c = self::data($r)['consignment'] ?? [];

        return ['consignment_id' => self::str($c['consignment_id'] ?? null), 'tracking_code' => self::or($c['tracking_code'] ?? null, '')];
    }

    public static function trackSteadfast(array $config, string $consignmentId, ?string $trackingCode): array
    {
        if (! $config['api_key'] || ! $config['api_secret']) {
            throw new \RuntimeException('Steadfast API credentials not configured');
        }
        $url = $trackingCode ? self::STEADFAST.'/status_by_trackingcode/'.$trackingCode : self::STEADFAST.'/status_by_cid/'.$consignmentId;
        $r = Http::withHeaders(['Api-Key' => $config['api_key'], 'Secret-Key' => $config['api_secret']])->get($url);
        if (! $r->successful()) {
            throw new \RuntimeException(self::isHtml($r)
                ? 'Steadfast server error (HTTP '.$r->status().'). সার্ভার সাময়িকভাবে অনুপলব্ধ।'
                : 'Steadfast tracking failed: '.$r->body());
        }
        $data = self::data($r);

        return ['status' => self::or(is_array($data) ? ($data['delivery_status'] ?? null) : null, 'unknown'), 'details' => $data];
    }

    // --- RedX --------------------------------------------------------------------------------------

    public static function createRedx(array $config, array $req): array
    {
        if (! $config['api_key']) {
            throw new \RuntimeException('RedX API credentials not configured');
        }
        $amount = $req['amount_to_collect'] ?? null;
        $r = Http::withHeaders(['API-ACCESS-TOKEN' => 'Bearer '.$config['api_key']])->asJson()
            ->post(self::REDX.'/parcel', [
                'customer_name' => $req['recipient_name'] ?? null,
                'customer_phone' => self::normalizeBDPhone((string) ($req['recipient_phone'] ?? '')),
                'delivery_area' => self::or($req['recipient_area'] ?? null, 'Dhaka'),
                'delivery_area_id' => self::or($req['recipient_zone'] ?? null, 1),
                'customer_address' => $req['recipient_address'] ?? null,
                'merchant_invoice_id' => $req['order_id'] ?? null,
                'cash_collection_amount' => self::js($amount),
                'parcel_weight' => self::js(self::or($req['item_weight'] ?? null, 500)),
                'instruction' => self::or($req['special_instruction'] ?? null, ''),
                'value' => self::js($amount),
                'pickup_store_id' => self::or($req['store_id'] ?? null, ''),
                'parcel_details_json' => json_encode([[
                    'name' => self::or($req['item_description'] ?? null, 'ChinaStoreBD Items'),
                    'category' => 'Fashion', 'value' => $amount,
                ]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ]);
        if (! $r->successful()) {
            throw new \RuntimeException('RedX order creation failed: '.$r->body());
        }
        $id = self::str(self::data($r)['tracking_id'] ?? null);

        return ['consignment_id' => $id, 'tracking_code' => $id];
    }

    public static function trackRedx(array $config, string $trackingId): array
    {
        if (! $config['api_key']) {
            throw new \RuntimeException('RedX API credentials not configured');
        }
        $r = Http::withHeaders(['API-ACCESS-TOKEN' => 'Bearer '.$config['api_key']])->get(self::REDX.'/parcel/track/'.$trackingId);
        if (! $r->successful()) {
            throw new \RuntimeException('RedX tracking failed: '.$r->body());
        }
        $data = self::data($r);

        return ['status' => self::or(is_array($data) ? ($data['parcel']['status'] ?? null) : null, 'unknown'), 'details' => $data];
    }

    // --- helpers -----------------------------------------------------------------------------------

    /** response.json(): throws like JavaScript when the body is not JSON. */
    private static function data(HttpResponse $r): mixed
    {
        return json_decode($r->body(), true, 512, JSON_THROW_ON_ERROR);
    }

    private static function isHtml(HttpResponse $r): bool
    {
        $t = trim($r->body());

        return str_starts_with($t, '<!') || str_starts_with($t, '<html');
    }

    /** JavaScript `a || b`. */
    private static function or(mixed $a, mixed $b): mixed
    {
        return ($a === null || $a === false || $a === '' || $a === 0 || $a === 0.0) ? $b : $a;
    }

    /** `x?.toString() || ""` */
    private static function str(mixed $v): string
    {
        return $v === null ? '' : self::js($v);
    }

    /** String(x) for JSON values. */
    public static function js(mixed $v): string
    {
        return match (true) {
            $v === null => 'null',
            is_bool($v) => $v ? 'true' : 'false',
            is_array($v) => array_is_list($v) ? implode(',', array_map([self::class, 'js'], $v)) : '[object Object]',
            default => (string) $v,
        };
    }
}
