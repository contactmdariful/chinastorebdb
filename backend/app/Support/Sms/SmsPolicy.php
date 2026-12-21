<?php

namespace App\Support\Sms;

use Carbon\CarbonImmutable;

/** Port of _shared/smsPolicy.ts. */
final class SmsPolicy
{
    public const INCOMPLETE_ALERT_DELAY_SECONDS = 300;

    /** Bangla digits allowed; → 8801XXXXXXXXX, or throws for anything else. */
    public static function normalizePhone(string $phone): string
    {
        $digits = preg_replace('/\D/', '', strtr($phone, ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']));
        $local = str_starts_with($digits, '880') ? substr($digits, 2) : $digits;
        if (! preg_match('/^01[3-9]\d{8}$/', $local)) {
            throw new \InvalidArgumentException('Invalid Bangladesh SMS phone number');
        }

        return '88'.$local;
    }

    /** An incomplete (abandoned) order, not deleted, created at least five minutes ago. */
    public static function incompleteAlertEligible(object $order): bool
    {
        if ($order->status !== 'abandoned' || (int) $order->is_deleted || ! $order->created_at) {
            return false;
        }

        return CarbonImmutable::parse($order->created_at, 'UTC')->addSeconds(self::INCOMPLETE_ALERT_DELAY_SECONDS) <= now('UTC');
    }

    /** send-sms's looser formatting: digits, then make sure it starts with 88. */
    public static function formatLoose(string $phone): string
    {
        $c = preg_replace('/\D/', '', $phone);
        if (str_starts_with($c, '0')) {
            $c = '88'.$c;
        }
        if (! str_starts_with($c, '88')) {
            $c = '88'.$c;
        }

        return $c;
    }
}
