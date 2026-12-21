<?php

namespace App\Support\Meta;

use App\Support\Orders\OrderEffects;

/**
 * Ports of _shared/metaCompatible.ts (phone, hash, matchingData, originalVisitor) and
 * _shared/metaCustomer.ts (districtFromAddress, splitName, normalizeCustomer).
 * Checked against the TypeScript on the same inputs (tests/fixtures/meta-parity.json).
 */
final class MetaMatching
{
    public const HASH_FIELDS = ['ph', 'em', 'fn', 'ln', 'ct', 'st', 'zp', 'country', 'external_id'];

    private const BN_DIGITS = ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9'];

    // District → division (all 64 districts). Meta format: lowercase letters only.
    private const DIVISIONS = [
        'dhaka' => ['dhaka', 'faridpur', 'gazipur', 'gopalganj', 'kishoreganj', 'madaripur', 'manikganj', 'munshiganj', 'narayanganj', 'narsingdi', 'rajbari', 'shariatpur', 'tangail'],
        'chattogram' => ['bandarban', 'brahmanbaria', 'chandpur', 'chattogram', 'cumilla', 'coxsbazar', 'feni', 'khagrachhari', 'lakshmipur', 'noakhali', 'rangamati'],
        'rajshahi' => ['bogura', 'joypurhat', 'naogaon', 'natore', 'chapainawabganj', 'pabna', 'rajshahi', 'sirajganj'],
        'khulna' => ['bagerhat', 'chuadanga', 'jashore', 'jhenaidah', 'khulna', 'kushtia', 'magura', 'meherpur', 'narail', 'satkhira'],
        'barishal' => ['barguna', 'barishal', 'bhola', 'jhalokathi', 'patuakhali', 'pirojpur'],
        'sylhet' => ['habiganj', 'moulvibazar', 'sunamganj', 'sylhet'],
        'rangpur' => ['dinajpur', 'gaibandha', 'kurigram', 'lalmonirhat', 'nilphamari', 'panchagarh', 'rangpur', 'thakurgaon'],
        'mymensingh' => ['jamalpur', 'mymensingh', 'netrokona', 'sherpur'],
    ];

    private const ALIASES = [
        'chittagong' => 'chattogram', 'ctg' => 'chattogram', 'comilla' => 'cumilla', 'coxbazar' => 'coxsbazar', 'bogra' => 'bogura', 'jessore' => 'jashore',
        'barisal' => 'barishal', 'jhalakati' => 'jhalokathi', 'jhalokati' => 'jhalokathi', 'moulvibazaar' => 'moulvibazar', 'maulvibazar' => 'moulvibazar',
        'netrakona' => 'netrokona', 'nawabganj' => 'chapainawabganj', 'laxmipur' => 'lakshmipur', 'narshingdi' => 'narsingdi', 'khagrachari' => 'khagrachhari',
        'brahmanbaria' => 'brahmanbaria', 'hobiganj' => 'habiganj', 'chapai' => 'chapainawabganj', 'joypurhat' => 'joypurhat', 'jaipurhat' => 'joypurhat',
    ];

    private const BANGLA = [
        'ঢাকা' => 'dhaka', 'ফরিদপুর' => 'faridpur', 'গাজীপুর' => 'gazipur', 'গাজিপুর' => 'gazipur', 'গোপালগঞ্জ' => 'gopalganj', 'কিশোরগঞ্জ' => 'kishoreganj',
        'মাদারীপুর' => 'madaripur', 'মাদারিপুর' => 'madaripur', 'মানিকগঞ্জ' => 'manikganj', 'মুন্সীগঞ্জ' => 'munshiganj', 'মুন্সিগঞ্জ' => 'munshiganj',
        'নারায়ণগঞ্জ' => 'narayanganj', 'নারায়নগঞ্জ' => 'narayanganj', 'নরসিংদী' => 'narsingdi', 'নরসিংদি' => 'narsingdi', 'রাজবাড়ী' => 'rajbari', 'রাজবাড়ি' => 'rajbari',
        'শরীয়তপুর' => 'shariatpur', 'শরিয়তপুর' => 'shariatpur', 'টাঙ্গাইল' => 'tangail', 'বান্দরবান' => 'bandarban', 'ব্রাহ্মণবাড়িয়া' => 'brahmanbaria',
        'চাঁদপুর' => 'chandpur', 'চট্টগ্রাম' => 'chattogram', 'কুমিল্লা' => 'cumilla', 'কক্সবাজার' => 'coxsbazar', 'ফেনী' => 'feni', 'ফেনি' => 'feni',
        'খাগড়াছড়ি' => 'khagrachhari', 'লক্ষ্মীপুর' => 'lakshmipur', 'লক্ষীপুর' => 'lakshmipur', 'নোয়াখালী' => 'noakhali', 'নোয়াখালি' => 'noakhali',
        'রাঙ্গামাটি' => 'rangamati', 'রাঙামাটি' => 'rangamati', 'বগুড়া' => 'bogura', 'জয়পুরহাট' => 'joypurhat', 'নওগাঁ' => 'naogaon', 'নাটোর' => 'natore',
        'চাঁপাইনবাবগঞ্জ' => 'chapainawabganj', 'পাবনা' => 'pabna', 'রাজশাহী' => 'rajshahi', 'রাজশাহি' => 'rajshahi', 'সিরাজগঞ্জ' => 'sirajganj',
        'বাগেরহাট' => 'bagerhat', 'চুয়াডাঙ্গা' => 'chuadanga', 'যশোর' => 'jashore', 'ঝিনাইদহ' => 'jhenaidah', 'খুলনা' => 'khulna', 'কুষ্টিয়া' => 'kushtia',
        'মাগুরা' => 'magura', 'মেহেরপুর' => 'meherpur', 'নড়াইল' => 'narail', 'সাতক্ষীরা' => 'satkhira', 'বরগুনা' => 'barguna', 'বরিশাল' => 'barishal',
        'ভোলা' => 'bhola', 'ঝালকাঠি' => 'jhalokathi', 'পটুয়াখালী' => 'patuakhali', 'পিরোজপুর' => 'pirojpur', 'হবিগঞ্জ' => 'habiganj',
        'মৌলভীবাজার' => 'moulvibazar', 'সুনামগঞ্জ' => 'sunamganj', 'সিলেট' => 'sylhet', 'দিনাজপুর' => 'dinajpur', 'গাইবান্ধা' => 'gaibandha',
        'কুড়িগ্রাম' => 'kurigram', 'লালমনিরহাট' => 'lalmonirhat', 'নীলফামারী' => 'nilphamari', 'পঞ্চগড়' => 'panchagarh', 'রংপুর' => 'rangpur',
        'ঠাকুরগাঁও' => 'thakurgaon', 'জামালপুর' => 'jamalpur', 'ময়মনসিংহ' => 'mymensingh', 'নেত্রকোণা' => 'netrokona', 'নেত্রকোনা' => 'netrokona', 'শেরপুর' => 'sherpur',
    ];

    private const NAME_PREFIXES = ['md', 'mohammad', 'mohammed', 'muhammad', 'mohd', 'mst', 'most', 'mosammat', 'mrs', 'mr', 'ms', 'dr', 'মোঃ', 'মো', 'মোহাম্মদ', 'মুহাম্মদ', 'মোসাঃ', 'মোছাঃ', 'মিসেস'];

    public static function nfkc(string $s): string
    {
        return class_exists(\Normalizer::class) ? (\Normalizer::normalize($s, \Normalizer::FORM_KC) ?: $s) : $s;
    }

    /** String.prototype.trim() */
    public static function jsTrim(string $s): string
    {
        return preg_replace('/^[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+|[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+$/u', '', $s) ?? trim($s);
    }

    /** phone(): Bangladesh mobile in 8801XXXXXXXXX form, or null. */
    public static function phone(mixed $value): ?string
    {
        $t = OrderEffects::text($value, 40);
        if ($t === null) {
            return null;
        }
        $d = preg_replace('/\D/', '', strtr($t, self::BN_DIGITS));
        $n = str_starts_with($d, '880') ? $d : (str_starts_with($d, '0') ? '88'.$d : (str_starts_with($d, '1') ? '880'.$d : ''));

        return preg_match('/^8801[3-9][0-9]{8}$/', $n) ? $n : null;
    }

    /** hash(): SHA-256 hex of the trimmed, lower-cased value. */
    public static function hash(string $value): string
    {
        return hash('sha256', mb_strtolower(self::jsTrim($value)));
    }

    /** matchingData(): event user_data; the caller supplies the consent decision. */
    public static function matchingData(array $body, bool $allowed): array
    {
        $legacy = OrderEffects::record($body['user_data'] ?? null);
        $plain = array_merge($legacy, OrderEffects::record($body['matching_fields'] ?? null));
        $hashed = OrderEffects::record($body['hashed_matching'] ?? null);
        $out = [];
        foreach (self::HASH_FIELDS as $key) {
            // Event-level permission covers visitor identity; the matching decision controls contact fields.
            if (! $allowed && $key !== 'external_id') {
                continue;
            }
            $value = OrderEffects::text($plain[$key] ?? null, 500);
            if ($key === 'ph') {
                $value = self::phone($value);
            }
            if ($key === 'country' && $value) {
                $value = 'bd';
            }
            if (in_array($key, ['ct', 'st', 'zp'], true) && $value) {
                $value = preg_replace('/[^\p{L}\p{N}]/u', '', mb_strtolower(self::nfkc($value)));
            }
            $supplied = OrderEffects::text($hashed[$key] ?? null, 64);
            if ($value) {
                $out[$key] = [self::hash($value)];
            } elseif ($supplied && preg_match('/^[a-f0-9]{64}$/i', $supplied)) {
                $out[$key] = [strtolower($supplied)];
            }
        }
        foreach (['fbp', 'fbc'] as $key) {
            if ($v = OrderEffects::browserId($legacy[$key] ?? null)) {
                $out[$key] = $v;
            }
        }

        return $out;
    }

    /** originalVisitor(): the real visitor's identifiers saved on the order (never the staff browser). */
    public static function originalVisitor(array $order, ?int $nowMs = null): array
    {
        $out = [];
        foreach (['fbp', 'fbc'] as $key) {
            if ($v = OrderEffects::browserId($order[$key] ?? null, $nowMs)) {
                $out[$key] = $v;
            }
        }
        $clickAt = is_string($order['meta_click_time'] ?? null) ? strtotime($order['meta_click_time']) : false;
        $clickMs = $clickAt === false ? null : (int) floor((float) (new \DateTimeImmutable($order['meta_click_time']))->format('U.u') * 1000); // Date.parse keeps whole milliseconds
        $clickId = OrderEffects::text($order['fb_click_id'] ?? null, 500);
        if (! isset($out['fbc']) && $clickMs !== null && $clickId && preg_match('/^[A-Za-z0-9_-]+$/', $clickId)) {
            if ($v = OrderEffects::browserId("fb.1.$clickMs.$clickId", $nowMs)) {
                $out['fbc'] = $v;
            }
        }
        if ($ip = self::publicIpv6($order['meta_client_ip'] ?? null) ?? OrderEffects::text($order['ip_address'] ?? null, 100)) {
            $out['client_ip_address'] = $ip;
        }
        if ($ua = OrderEffects::text($order['meta_client_user_agent'] ?? null, 2000)) {
            $out['client_user_agent'] = $ua;
        }

        return $out;
    }

    // --- metaCustomer.ts -----------------------------------------------------------------------

    private static function divisionOf(): array
    {
        static $map;
        if ($map === null) {
            $map = [];
            foreach (self::DIVISIONS as $d => $list) {
                foreach ($list as $c) {
                    $map[$c] = $d;
                }
            }
        }

        return $map;
    }

    /** A public IPv6 address, or null (only IPv6 is taken from the browser; never private or reserved ranges). */
    public static function publicIpv6(mixed $value): ?string
    {
        if (! is_string($value) || strlen($value) > 45) {
            return null;
        }
        $ip = filter_var(trim($value), FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);

        return $ip === false ? null : $ip;
    }

    /**
     * The server's richer place for order events (OrderPlaced, Purchase): staff-checked orders.geo_* first, else
     * BdAddress (upazila/thana → postcode). normalizeCustomer() itself stays identical to the page's metaCustomer.ts.
     */
    public static function withPlace(array $n, ?array $geo, ?string $address, ?string $zone): array
    {
        $geo = $geo !== null && ! empty($geo['district']) ? $geo : \App\Support\Geo\BdAddress::parse($address, $zone);
        $district = $geo['district'] ?? null;
        if ($district !== null && isset(self::divisionOf()[$district])) {
            $n['ct'] = $district;
            $n['st'] = self::divisionOf()[$district];
        }
        if (! empty($geo['postcode']) && preg_match('/^\d{4}$/', (string) $geo['postcode'])) {
            $n['zp'] = (string) $geo['postcode'];
        }

        return $n;
    }

    /** Hashed customer ID from the phone (sha256 of "zb_cust_" + 8801…): the same buyer across orders. */
    public static function customerId(?string $phone): ?string
    {
        $ph = $phone !== null ? self::phone($phone) : null;

        return $ph ? hash('sha256', 'zb_cust_'.$ph) : null;
    }

    /** Division of a district in Meta format, or null. */
    public static function divisionOfDistrict(string $district): ?string
    {
        return self::divisionOf()[$district] ?? null;
    }

    /** The district named in the address; only an unambiguous single match counts. */
    public static function districtFromAddress(?string $address): ?string
    {
        if ($address === null || $address === '') {
            return null;
        }
        $found = [];
        $text = self::nfkc($address);
        foreach (self::BANGLA as $bn => $en) {
            if (str_contains($text, $bn)) {
                $found[$en] = true;
            }
        }
        $clean = preg_replace('/[^a-z]+/', ' ', preg_replace("/['’`.]/u", '', mb_strtolower($text)));
        $words = array_values(array_filter(explode(' ', trim($clean)), fn ($w) => $w !== ''));
        $cand = $words;
        for ($i = 1; $i < count($words); $i++) {
            $cand[] = $words[$i - 1].$words[$i];
        }
        for ($i = 2; $i < count($words); $i++) {
            $cand[] = $words[$i - 2].$words[$i - 1].$words[$i];
        }
        $div = self::divisionOf();
        foreach (array_unique($cand) as $c) {
            $canonical = isset($div[$c]) ? $c : (self::ALIASES[$c] ?? null);
            if ($canonical) {
                $found[$canonical] = true;
            }
        }

        return count($found) === 1 ? array_key_first($found) : null;
    }

    /** @return array{fn?: string, ln?: string} */
    public static function splitName(?string $full): array
    {
        $parts = preg_split('/\s+/u', self::jsTrim(self::nfkc($full ?? '')), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $named = [];
        foreach ($parts as $i => $p) {
            $key = preg_replace('/\.$/', '', preg_replace('/\.$/', '', mb_strtolower($p)));
            if ($i < count($parts) - 1 && in_array($key, self::NAME_PREFIXES, true)) {
                continue;
            }
            $named[] = $p;
        }
        $letters = fn (string $v) => preg_replace('/[^\p{L}\p{M}]/u', '', mb_strtolower(self::nfkc($v)));
        $fn = $named !== [] ? $letters($named[0]) : '';
        $ln = count($named) > 1 ? $letters($named[count($named) - 1]) : '';
        $out = [];
        if ($fn !== '') {
            $out['fn'] = $fn;
        }
        if ($ln !== '') {
            $out['ln'] = $ln;
        }

        return $out;
    }

    /** Meta-format plain values (before hashing). Never invents missing fields. */
    public static function normalizeCustomer(array $c): array
    {
        $out = [];
        if (! empty($c['phone']) && ($ph = self::phone($c['phone']))) {
            $out['ph'] = $ph;
        }
        $em = isset($c['email']) && is_string($c['email']) ? mb_strtolower(self::jsTrim($c['email'])) : '';
        if ($em !== '' && preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u', $em)) {
            $out['em'] = $em;
        }
        $out += self::splitName($c['name'] ?? null);
        $district = self::districtFromAddress($c['address'] ?? null) ?? (($c['shippingZone'] ?? null) === 'inside_dhaka' ? 'dhaka' : null);
        if ($district) {
            $out['ct'] = $district;
            $out['st'] = self::divisionOf()[$district];
        }
        if (isset($c['address']) && is_string($c['address'])
            && preg_match('/(?:^|\D)(\d{4})(?:\D|$)/', strtr($c['address'], self::BN_DIGITS), $m)
            && (int) $m[1] >= 1000 && (int) $m[1] <= 9499) {
            $out['zp'] = $m[1];
        }
        $out['country'] = 'bd';

        return $out;
    }
}
