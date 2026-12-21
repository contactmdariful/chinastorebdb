<?php

namespace App\Support\Payments;

use Illuminate\Support\Facades\DB;

/** The four supported providers and their saved settings. */
final class Gateways
{
    public const PROVIDERS = [
        'uddoktapay' => UddoktaPayGateway::class,
        'sslcommerz' => SslCommerzGateway::class,
        'paystation' => PayStationGateway::class,
        'eps' => EpsGateway::class,
    ];

    /** Saved settings of one provider ([] when nothing is saved). */
    public static function settings(string $id): array
    {
        $all = json_decode((string) DB::table('site_settings')->where('key', 'payment_gateways')->value('value'), true);
        $one = is_array($all) ? ($all['providers'][$id] ?? []) : [];

        return is_array($one) ? $one : [];
    }

    public static function make(string $id): ?Gateway
    {
        $class = self::PROVIDERS[$id] ?? null;

        return $class ? new $class(self::settings($id)) : null;
    }

    /** Providers a customer can use right now: turned on and fully configured. @return array<string, Gateway> */
    public static function enabled(): array
    {
        $out = [];
        foreach (array_keys(self::PROVIDERS) as $id) {
            $g = self::make($id);
            if ($g && ! empty(self::settings($id)['enabled']) && $g->configured()) {
                $out[$id] = $g;
            }
        }

        return $out;
    }

    public static function str(array $s, string $k): string
    {
        return trim((string) ($s[$k] ?? ''));
    }
}
