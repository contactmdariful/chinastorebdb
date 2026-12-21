<?php

namespace App\Support\Rest;

/** Postgres column defaults that are expressions or JSON literals (MySQL cannot declare them). */
final class Defaults
{
    /** @return array<string, callable(): mixed> */
    public static function for(string $table): array
    {
        $now = fn () => now('UTC')->format('Y-m-d H:i:s.u');
        $dhakaToday = fn () => now('Asia/Dhaka')->toDateString(); // CURRENT_DATE as seen by the shop

        return match ($table) {
            'homepage_sections' => ['config' => fn () => '{}', 'settings' => fn () => '{}'],
            'site_settings' => ['value' => fn () => '{}'],
            'theme_settings' => ['config' => fn () => '{}'],
            'abandoned_checkouts' => ['cart_items' => fn () => '[]', 'expires_at' => fn () => now('UTC')->addDay()->format('Y-m-d H:i:s.u')],
            'expenses' => ['expense_date' => $dhakaToday],
            'incomes' => ['income_date' => $dhakaToday],
            'order_sms_jobs' => ['due_at' => $now],
            default => [],
        };
    }
}
