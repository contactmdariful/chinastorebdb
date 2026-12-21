<?php

namespace App\Support\Meta;

use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;

/**
 * A buyer who comes back (EMQ plan §4.3). After an order the server sets an httpOnly cookie that holds only the
 * customer's ID, signed so it cannot be forged. On later visits the server looks the customer up and adds their
 * hashed details (ph, fn, ln, ct, st, zp, country, customer external_id) to every Conversions API event it sends.
 * Nothing readable reaches the browser: no name, phone or address is ever in a cookie or in the page.
 */
final class ReturningCustomer
{
    public const COOKIE = 'zb_cid';

    private const DAYS = 180;

    /** @var array<string, array> */
    private static array $cache = [];

    public static function cookie(string $customerId, string $host): ?Cookie
    {
        if (! preg_match('/^[0-9a-f-]{36}$/i', $customerId)) {
            return null;
        }
        $domain = in_array(strtolower($host), ['chinastorebdb.com', 'www.chinastorebdb.com'], true) ? 'chinastorebdb.com' : null;

        return Cookie::create(self::COOKIE, $customerId.'.'.self::sign($customerId), time() + self::DAYS * 86400, '/', $domain, true, true, true, 'lax');
    }

    /** The customer ID from a valid signed cookie, else null. */
    public static function fromRequest(Request $request): ?string
    {
        $raw = (string) $request->cookies->get(self::COOKIE, '');
        if (! preg_match('/^([0-9a-f-]{36})\.([0-9a-f]{32})$/i', $raw, $m)) {
            return null;
        }

        return hash_equals(self::sign($m[1]), strtolower($m[2])) ? strtolower($m[1]) : null;
    }

    /** Plain Meta-format values for this customer (hashed by the caller, never sent anywhere plain). */
    public static function matching(string $customerId): array
    {
        if (isset(self::$cache[$customerId])) {
            return self::$cache[$customerId];
        }
        $out = [];
        try {
            $c = DB::table('customers')->where('id', $customerId)->first(['name', 'phone', 'address']);
            if ($c) {
                $o = DB::table('orders')->where('customer_id', $customerId)->where('is_deleted', 0)->orderByDesc('created_at')
                    ->first(['customer_address', 'shipping_zone', 'geo_district', 'geo_postcode']);
                $address = $o->customer_address ?? $c->address;
                $n = MetaMatching::normalizeCustomer(['name' => $c->name, 'phone' => $c->phone, 'address' => $address, 'shippingZone' => $o->shipping_zone ?? null]);
                $geo = ($o->geo_district ?? null) ? ['district' => $o->geo_district, 'postcode' => $o->geo_postcode] : null;
                $out = MetaMatching::withPlace($n, $geo, $address, $o->shipping_zone ?? null);
                if ($cid = MetaMatching::customerId($c->phone)) {
                    $out['customer_external_id'] = $cid;
                }
            }
        } catch (\Throwable) {
            $out = [];
        }

        return self::$cache[$customerId] = $out;
    }

    private static function sign(string $id): string
    {
        return substr(hash_hmac('sha256', 'zb_cid|'.strtolower($id), (string) config('app.key')), 0, 32);
    }
}
