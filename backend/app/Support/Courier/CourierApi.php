<?php

namespace App\Support\Courier;

use Illuminate\Http\Client\Response as HttpResponse;
use Illuminate\Support\Facades\Http;

/**
 * Steadfast's booking and status calls plus the helpers every courier shares. The other couriers are in
 * Drivers/. Failures throw \RuntimeException.
 */
final class CourierApi
{
    public const STEADFAST = 'https://portal.packzy.com/api/v1';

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

    // --- Steadfast ---------------------------------------------------------------------------------

    public static function createSteadfast(array $config, array $req): array
    {
        if (! $config['api_key'] || ! $config['api_secret']) {
            throw new \RuntimeException('Steadfast API credentials not configured');
        }
        $r = Http::withHeaders(['Api-Key' => $config['api_key'], 'Secret-Key' => $config['api_secret']])->asJson()
            ->post(self::STEADFAST.'/create_order', [
                'invoice' => preg_replace('/[^A-Za-z0-9_\-]/', '', (string) self::or($req['invoice_ref'] ?? null, $req['order_id'] ?? '')) ?: null,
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
