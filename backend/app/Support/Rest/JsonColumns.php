<?php

namespace App\Support\Rest;

/**
 * Columns that were jsonb in Supabase. Kept as an explicit list because MariaDB (common on cPanel)
 * reports JSON columns as LONGTEXT, so the column type cannot be trusted. SchemaTest checks this list
 * against the JSON columns MySQL reports.
 */
final class JsonColumns
{
    public const MAP = [
        'abandoned_checkouts' => ['cart_items'],
        'activity_logs' => ['details'],
        'couriers' => ['settings'],
        'fb_purchase_events' => ['payload', 'response'],
        'fraud_check_cache' => ['result', 'courier_data'],
        'homepage_sections' => ['config', 'settings'],
        'meta_event_log' => ['meta_response'],
        'order_events' => ['details'],
        'orders' => ['recovery_metadata'],
        'payments' => ['gateway_response'],
        'products' => ['faqs', 'highlights', 'quantity_tiers', 'cross_sell_ids'],
        'site_settings' => ['value'],
        'sms_logs' => ['response', 'provider_response'],
        'theme_settings' => ['config'],
        'users' => ['user_metadata', 'app_metadata'],
        'webhook_logs' => ['payload', 'request_headers', 'response_sent'],
    ];

    public static function has(string $table, string $column): bool
    {
        return in_array($column, self::MAP[$table] ?? [], true);
    }

    /** Type name to use for conversions: "json" for JSON columns whatever the server reports. */
    public static function type(string $table, string $column, string $reported): string
    {
        return self::has($table, $column) ? 'json' : strtolower($reported);
    }
}
