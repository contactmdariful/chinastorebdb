<?php

namespace App\Support\Import;

/**
 * What is copied from Supabase and in which order (parents before children).
 * Every public table of the Supabase project is listed; ImportTest asserts the list
 * matches the MySQL schema so a new table can never be silently skipped.
 */
final class SupabaseImportPlan
{
    /** @return list<string> */
    public static function tables(): array
    {
        return [
            // catalog
            'brands', 'categories', 'colors', 'sizes', 'products', 'product_categories', 'product_images',
            'product_variants', 'product_specifications', 'product_reviews',
            // content & settings
            'banners', 'menus', 'menu_items', 'footer_links', 'footer_settings', 'homepage_sections', 'static_pages',
            'site_settings', 'theme_settings', 'storefront_revision', 'newsletter_subscribers', 'payment_methods',
            // customers & orders
            'customers', 'customer_auth_tokens', 'customer_otps', 'couriers', 'orders', 'order_items', 'order_events',
            'order_advance_payments', 'payments', 'abandoned_checkouts', 'return_inspections',
            'order_limit_notifications', 'blocked_entries', 'fraud_check_cache',
            // stock history (needs users + variants)
            'stock_adjustments',
            // courier, sms, meta
            'courier_status_events', 'courier_sync_leases', 'courier_tracking_messages', 'webhook_logs',
            'order_sms_jobs', 'order_sms_dispatch_config', 'sms_logs',
            'fb_purchase_events', 'meta_event_log', 'meta_outbox',
            // team & permissions
            'permissions', 'role_permissions', 'user_roles', 'user_permissions', 'team_profiles', 'activity_logs',
            // accounting
            'expense_categories', 'expenses', 'income_categories', 'incomes',
        ];
    }

    /**
     * Columns added after the move that Supabase never had; the copy leaves them empty (NULL).
     *
     * @return array<string, list<string>>
     */
    public static function localOnlyColumns(): array
    {
        return [
            'team_profiles' => ['designation', 'address', 'emergency_contact', 'notes'],
            'orders' => ['call_status', 'follow_up_at', 'follow_up_note', 'delivered_at', 'courier_charge', 'cod_charge', 'cod_collected',
                'courier_charge_source', 'courier_payment_ref', 'courier_paid_at', 'cancel_reason', 'cancel_note', 'assigned_to', 'assigned_name', 'assigned_at', 'first_contact_at',
                'geo_division', 'geo_district', 'geo_upazila', 'geo_postcode', 'geo_confidence', 'geo_source', 'meta_client_ip'],
            'products' => ['offer_ends_at', 'warranty_text', 'warranty_terms', 'faqs', 'extra_cost', 'highlights', 'quantity_tiers', 'cross_sell_ids'],
            'order_items' => ['extra_cost', 'regular_price'],
            'product_reviews' => ['is_verified', 'district', 'image_url'],
            'banners' => ['mobile_image_url', 'placement'],
            'meta_event_log' => ['event_url', 'has_fbc', 'has_ipv6'],
        ];
    }

    /**
     * Totals compared between Supabase and MySQL after the import (besides row counts).
     *
     * @return array<string, list<string>> table => numeric columns to SUM
     */
    public static function checksums(): array
    {
        return [
            'orders' => ['total', 'subtotal', 'shipping_cost'],
            'order_items' => ['total', 'quantity'],
            'product_variants' => ['stock'],
            'products' => ['price'],
            'payments' => ['amount'],
            'expenses' => ['amount'],
            'incomes' => ['amount'],
            'customers' => ['total_orders'],
        ];
    }
}
