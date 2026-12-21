<?php

namespace App\Support\Sms;

use Illuminate\Support\Facades\Log;

/**
 * Port of supabase/functions/_shared/smsText.ts — the single source for every SMS text (the
 * frontend keeps using its TypeScript copy for its own previews). Each builder lists richer variants
 * first and the first that fits ONE segment is sent. Every message ends with "chinastorebdb.com".
 *
 * Returned shape: ['text', 'encoding', 'units', 'segments', 'limit', 'fits'].
 */
final class SmsText
{
    public const SITE = 'chinastorebdb.com';

    private const GSM_BASIC = "@£\$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";

    private const GSM_EXT = "^{}\\[~]|€\f";

    /** @return array{encoding: string, units: int, segments: int, limit: int} */
    public static function info(string $text): array
    {
        static $basic, $ext;
        $basic ??= array_flip(mb_str_split(self::GSM_BASIC));
        $ext ??= array_flip(mb_str_split(self::GSM_EXT));
        $units = 0;
        foreach (mb_str_split($text) as $ch) {
            if (isset($basic[$ch])) {
                $units += 1;
            } elseif (isset($ext[$ch])) {
                $units += 2;
            } else {
                $u = self::utf16Length($text);

                return ['encoding' => 'UCS-2', 'units' => $u, 'limit' => 70, 'segments' => $u <= 70 ? 1 : (int) ceil($u / 67)];
            }
        }

        return ['encoding' => 'GSM-7', 'units' => $units, 'limit' => 160, 'segments' => $units <= 160 ? 1 : (int) ceil($units / 153)];
    }

    /** clean(): String(v ?? ''), whitespace runs → one space, trimmed. */
    public static function clean(mixed $v): string
    {
        $s = match (true) {
            $v === null => '',
            is_bool($v) => $v ? 'true' : 'false',
            is_float($v) => self::jsNumber($v),
            default => (string) $v,
        };

        return self::jsTrim(preg_replace('/[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+/u', ' ', $s) ?? $s);
    }

    /** First variant that fits one segment; otherwise the shortest (never cut mid-value). */
    public static function fit(array $bodies): array
    {
        $all = [];
        foreach ($bodies as $b) {
            if (is_string($b) && $b !== '') {
                $all[] = self::clean($b).' '.self::SITE;
            }
        }
        foreach ($all as $text) {
            $i = self::info($text);
            if ($i['segments'] === 1) {
                return ['text' => $text] + $i + ['fits' => true];
            }
        }
        $text = array_reduce(array_slice($all, 1), fn ($a, $b) => self::info($b)['units'] < self::info($a)['units'] ? $b : $a, $all[0]);
        Log::error('_SHARED_SMSTEXT_E01');

        return ['text' => $text] + self::info($text) + ['fits' => false];
    }

    public static function hasStatus(string $status): bool
    {
        return in_array($status, ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned'], true);
    }

    /** @param array{name?: ?string, orderNumber: string, trackingCode?: ?string, trackingLink?: ?string} $d */
    public static function status(string $status, string $lang, array $d): array
    {
        $n = self::clean($d['orderNumber'] ?? '');
        $name = self::clean($d['name'] ?? null);
        $code = self::clean($d['trackingCode'] ?? null);
        $link = self::clean($d['trackingLink'] ?? null);
        $bn = $lang === 'bn';
        $and = fn (string ...$parts) => array_reduce($parts, fn ($ok, $p) => $ok && $p !== '', true);

        $bodies = match ($status) {
            'pending' => $bn
                ? [$name !== '' ? "$name, অর্ডার #$n পেয়েছি। শীঘ্রই কনফার্ম করা হবে।" : false, $name !== '' ? "$name, অর্ডার #$n পেয়েছি।" : false, "অর্ডার #$n পেয়েছি। শীঘ্রই কনফার্ম করা হবে।", "অর্ডার #$n পেয়েছি।"]
                : [$name !== '' ? "Hi $name, we received your order #$n. We'll confirm it shortly. Thank you!" : false, "We received your order #$n. We'll confirm it shortly. Thank you!"],
            'confirmed' => $bn
                ? [$name !== '' ? "$name, অর্ডার #$n কনফার্ম হয়েছে। পাঠানো হলে জানাবো।" : false, $name !== '' ? "$name, অর্ডার #$n কনফার্ম হয়েছে।" : false, "অর্ডার #$n কনফার্ম হয়েছে। পাঠানো হলে জানাবো।", "অর্ডার #$n কনফার্ম হয়েছে।"]
                : [$name !== '' ? "Hi $name, your order #$n is confirmed. We'll notify you when it ships." : false, "Your order #$n is confirmed. We'll notify you when it ships."],
            'shipped' => $bn
                ? [$and($name, $link) ? "$name, অর্ডার #$n পাঠানো হয়েছে। ট্র্যাক: $link" : false, $link !== '' ? "অর্ডার #$n পাঠানো হয়েছে। ট্র্যাক: $link" : false,
                    $code !== '' ? "অর্ডার #$n পাঠানো হয়েছে। ট্র্যাকিং: $code" : false, $code !== '' ? "অর্ডার #$n পাঠানো হয়েছে। কোড: $code" : false, $code !== '' ? "#$n পাঠানো হয়েছে। কোড: $code" : false, "অর্ডার #$n পাঠানো হয়েছে। ট্র্যাক করুন:"]
                : [$and($name, $link) ? "Hi $name, your order #$n has shipped. Track: $link" : false, $link !== '' ? "Your order #$n has shipped. Track: $link" : false,
                    $code !== '' ? "Your order #$n has shipped. Tracking: $code" : false, "Your order #$n has shipped. Track at"],
            'delivered' => $bn
                ? [$name !== '' ? "$name, অর্ডার #$n ডেলিভারি হয়েছে। ধন্যবাদ!" : false, "অর্ডার #$n ডেলিভারি হয়েছে। কেনাকাটার জন্য ধন্যবাদ!", "অর্ডার #$n ডেলিভারি হয়েছে।"]
                : [$name !== '' ? "Hi $name, your order #$n has been delivered. Thank you for shopping with us!" : false, "Your order #$n has been delivered. Thank you for shopping with us!"],
            'cancelled' => $bn
                ? [$name !== '' ? "$name, অর্ডার #$n বাতিল হয়েছে। প্রয়োজনে যোগাযোগ করুন।" : false, "অর্ডার #$n বাতিল হয়েছে। প্রয়োজনে যোগাযোগ করুন।", "অর্ডার #$n বাতিল হয়েছে।"]
                : [$name !== '' ? "Hi $name, your order #$n has been cancelled. Contact us if you need help." : false, "Your order #$n has been cancelled. Contact us if you need help."],
            'returned' => $bn
                ? [$name !== '' ? "$name, অর্ডার #$n ফেরত এসেছে। প্রয়োজনে যোগাযোগ করুন।" : false, "অর্ডার #$n ফেরত এসেছে। প্রয়োজনে যোগাযোগ করুন।", "অর্ডার #$n ফেরত এসেছে।"]
                : [$name !== '' ? "Hi $name, your order #$n has been returned. Contact us if you need help." : false, "Your order #$n has been returned. Contact us if you need help."],
        };

        return self::fit($bodies);
    }

    public static function adminOrder(string $orderNumber, ?string $name, int|float|string $total, ?string $address, bool $incomplete = false): array
    {
        $h = $incomplete ? 'Incomplete 5 min!' : 'New order!';
        $n = self::clean($orderNumber);
        $nm = self::clean($name);
        $addr = self::clean($address);
        $t = 'BDT '.self::clean($total);

        return self::fit([
            $nm !== '' && $addr !== '' ? "$h #$n - $nm - $t - $addr" : false,
            $nm !== '' ? "$h #$n - $nm - $t" : false,
            "$h #$n - $t",
        ]);
    }

    public static function riskOrder(string $orderNumber, ?string $name, ?string $phone, float $rating, int $ok, int $total): array
    {
        $n = self::clean($orderNumber);
        $nm = self::clean($name);
        $ph = self::clean($phone);
        $r = 'রেটিং '.self::jsRound($rating)."% ($ok/$total)";

        return self::fit([
            $nm !== '' && $ph !== '' ? "ঝুঁকিপূর্ণ অর্ডার #$n $nm $ph $r" : false,
            $ph !== '' ? "ঝুঁকিপূর্ণ অর্ডার #$n $ph $r" : false,
            "ঝুঁকিপূর্ণ অর্ডার #$n $r",
        ]);
    }

    public static function otp(string $otp): array
    {
        return self::fit(['Your verification code is '.self::clean($otp).'. Valid for 5 minutes. Do not share this code.']);
    }

    public static function cooldownReset(?string $name): array
    {
        $c = self::clean($name);

        return self::fit([$c !== '' ? "$c, আপনার অর্ডার লিমিট রিসেট হয়েছে। আবার অর্ডার করুন:" : false, 'আপনার অর্ডার লিমিট রিসেট হয়েছে। আবার অর্ডার করুন:']);
    }

    public static function paymentFailed(string $orderNumber, int|float|string $amount, ?string $name): array
    {
        $n = self::clean($orderNumber);
        $a = self::clean($amount);
        $c = self::clean($name);

        return self::fit([
            $c !== '' ? "$c, অর্ডার #$n এর ৳$a পেমেন্ট ব্যর্থ। আবার চেষ্টা করুন:" : false,
            "অর্ডার #$n এর ৳$a পেমেন্ট ব্যর্থ। আবার চেষ্টা করুন:",
            "অর্ডার #$n এর ৳$a পেমেন্ট ব্যর্থ।",
        ]);
    }

    public static function advancePayment(string $orderNumber, int|float|string $amount, ?string $name): array
    {
        $n = self::clean($orderNumber);
        $a = self::clean($amount);
        $c = self::clean($name);

        return self::fit([
            $c !== '' ? "Hi $c, we received your advance payment of Tk $a for order #$n. Your order is confirmed. Thank you!" : false,
            "We received your advance payment of Tk $a for order #$n. Your order is confirmed. Thank you!",
        ]);
    }

    /** @param list<array{name: string, stock: int}> $items */
    public static function lowStock(bool $critical, array $items): array
    {
        $head = ($critical ? 'CRITICAL' : 'LOW').' stock: '.count($items).' item(s).';
        $variants = [];
        for ($k = min(count($items), 5); $k >= 1; $k--) {
            $list = implode('; ', array_map(fn ($i) => self::clean($i['name']).': '.$i['stock'], array_slice($items, 0, $k)));
            $variants[] = "$head $list".(count($items) > $k ? ' +'.(count($items) - $k).' more' : '').'.';
        }
        $variants[] = "$head Check admin panel.";

        return self::fit($variants);
    }

    public static function test(string $lang): array
    {
        return self::fit([$lang === 'bn' ? 'এটি টেস্ট SMS। আপনার SMS সেটিংস ঠিক আছে।' : 'This is a test SMS. Your SMS settings are working correctly!']);
    }

    // --- JavaScript semantics -------------------------------------------------------------------

    public static function utf16Length(string $s): int
    {
        return intdiv(strlen((string) mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }

    private static function jsTrim(string $s): string
    {
        return preg_replace('/^[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+|[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+$/u', '', $s) ?? trim($s);
    }

    /** String(number): PHP 8 prints the shortest round-trip form, like JavaScript (7308.5, 720). */
    private static function jsNumber(float $v): string
    {
        return (string) $v;
    }

    /** Math.round: halves round up (towards +∞). */
    private static function jsRound(float $v): int
    {
        return (int) floor($v + 0.5);
    }
}
