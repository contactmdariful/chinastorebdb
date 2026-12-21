<?php

namespace App\Support\Auth;

/**
 * Minimal HS256 JWT, the same token format Supabase Auth issues (supabase-js decodes the payload).
 */
final class Jwt
{
    public static function encode(array $payload, string $secret): string
    {
        $header = self::b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $body = self::b64(json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        $sig = self::b64(hash_hmac('sha256', "$header.$body", $secret, true));

        return "$header.$body.$sig";
    }

    /** Payload when the signature and expiry are valid, otherwise null. */
    public static function decode(string $token, string $secret, ?int $now = null): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }
        [$h, $b, $s] = $parts;
        $header = json_decode(self::unb64($h), true);
        if (! is_array($header) || ($header['alg'] ?? null) !== 'HS256') {
            return null; // never accept "none" or other algorithms
        }
        $expected = self::b64(hash_hmac('sha256', "$h.$b", $secret, true));
        if (! hash_equals($expected, $s)) {
            return null;
        }
        $payload = json_decode(self::unb64($b), true);
        if (! is_array($payload) || ! isset($payload['exp']) || (int) $payload['exp'] <= ($now ?? time())) {
            return null;
        }

        return $payload;
    }

    private static function b64(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private static function unb64(string $s): string
    {
        return (string) base64_decode(strtr($s, '-_', '+/').str_repeat('=', (4 - strlen($s) % 4) % 4));
    }
}
