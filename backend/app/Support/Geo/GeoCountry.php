<?php

namespace App\Support\Geo;

/** Country of an IP from resources/geo (built from the regional registries; see tools/build-geoip.php). */
final class GeoCountry
{
    public static function of(?string $ip, ?string $dir = null): ?string
    {
        $bin = $ip !== null ? @inet_pton($ip) : false;
        if ($bin === false) {
            return null;
        }
        $dir ??= (string) (config('services.geo_dir') ?: resource_path('geo'));
        [$file, $key, $size, $w] = strlen($bin) === 4 ? ["$dir/v4.bin", $bin, 10, 4] : ["$dir/v6.bin", $bin, 34, 16];
        $h = @fopen($file, 'rb');
        if (! $h) {
            return null;
        }
        $n = intdiv((int) filesize($file), $size);
        $lo = 0;
        $hi = $n - 1;
        $found = null;
        while ($lo <= $hi) { // last record whose start <= ip
            $mid = intdiv($lo + $hi, 2);
            fseek($h, $mid * $size);
            $rec = (string) fread($h, $size);
            if (strcmp(substr($rec, 0, $w), $key) <= 0) {
                $found = $rec;
                $lo = $mid + 1;
            } else {
                $hi = $mid - 1;
            }
        }
        fclose($h);

        return $found !== null && strcmp($key, substr($found, $w, $w)) <= 0 ? substr($found, 2 * $w, 2) : null;
    }
}
