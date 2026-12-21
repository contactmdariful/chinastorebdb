<?php

/*
| Data API access rules: a 1:1 translation of the Supabase RLS policies (pg_policies, Nov 2026) and column grants.
|
| read / write:
|   'public'  anyone (anon + signed in)            'staff'  has_any_role(auth.uid())
|   'admin'   super_admin or admin                 'none'   no access through the API (server code only)
| public_read_where: rows anon/non-staff may read (staff read every row); [column, operator, value].
| public_insert: anyone may INSERT rows that pass the check (Supabase WITH CHECK); 'anon_only' = signed-out callers only.
| hidden: columns never returned and never filterable through the API (Supabase column grants).
*/

$staffAll = ['read' => 'staff', 'write' => 'staff'];
$publicRead = ['read' => 'public', 'write' => 'staff'];
$adminAll = ['read' => 'admin', 'write' => 'admin'];
$phone = ['trim_length' => [5, 30]];

return [
    // ---- catalog (public read, staff write) ----
    'brands' => $publicRead,
    'categories' => $publicRead,
    'colors' => $publicRead,
    'sizes' => $publicRead,
    'products' => $publicRead + ['hidden' => ['cost_price', 'extra_cost']],
    'product_categories' => $publicRead,
    'product_images' => $publicRead,
    'product_variants' => $publicRead,
    'product_specifications' => $publicRead,
    'product_reviews' => [
        'read' => 'staff', 'write' => 'staff',
        'public_read_where' => [['is_approved', '=', true]],
        'public_insert' => ['product_id' => ['required' => true], 'rating' => ['between' => [1, 5]], 'customer_name' => ['trim_length' => [1, 200]]],
        'hidden' => ['customer_phone'],
    ],
    'stock_adjustments' => $staffAll,

    // ---- content & settings ----
    'banners' => $publicRead,
    'menus' => $publicRead,
    'menu_items' => $publicRead,
    'footer_links' => $publicRead,
    'footer_settings' => $publicRead,
    'homepage_sections' => $publicRead,
    'static_pages' => $publicRead,
    'site_settings' => [
        'read' => 'staff', 'write' => 'staff',
        'public_read_where' => [['key', 'in', ['announcement_bar', 'site_info', 'shipping_rates', 'single_quantity_mode',
            'advance_payment_config', 'order_limit_config', 'meta_tracking_config', 'payment_gateway_public',
            'clarity_config', 'purchase_info', 'tracking_hub']]],
    ],
    'theme_settings' => ['read' => 'public', 'write' => 'admin'],
    'storefront_revision' => ['read' => 'public', 'write' => 'none', 'public_read_where' => [['id', '=', 1]]],
    'newsletter_subscribers' => $staffAll + ['public_insert' => ['email' => ['email' => true, 'max_length' => 320]]],
    'payment_methods' => ['read' => 'staff', 'write' => 'staff', 'public_read_where' => [['is_enabled', '=', true]]],

    // ---- customers & orders ----
    'customers' => $staffAll + ['public_insert' => ['name' => ['trim_length' => [1, 200]], 'phone' => $phone]],
    'customer_auth_tokens' => $staffAll,
    // Customer dashboard data: customers reach their own rows only through /functions/v1/customer-portal.
    'customer_otps' => $staffAll + ['public_insert' => ['phone' => $phone]],
    'couriers' => $staffAll,
    // Orders are never removed: "delete" in the admin moves them to Trash (is_deleted). Items stay with them.
    'orders' => $staffAll + ['no_delete' => true],
    'order_items' => $staffAll + ['no_delete' => true],
    'order_events' => ['read' => 'staff', 'write' => 'none'],
    'order_advance_payments' => $staffAll,
    'payments' => $staffAll,
    'abandoned_checkouts' => $staffAll + ['public_insert' => ['customer_phone' => $phone]],
    'return_inspections' => ['read' => 'staff', 'write' => 'none'],
    'order_limit_notifications' => $staffAll + ['public_insert' => ['phone' => $phone]],
    'blocked_entries' => $staffAll,
    'fraud_check_cache' => $staffAll + ['public_insert' => ['phone' => ['required' => true] + $phone], 'anon_only_insert' => true],

    // ---- courier / sms / meta ----
    'courier_status_events' => ['read' => 'staff', 'write' => 'none'],
    'courier_sync_leases' => ['read' => 'none', 'write' => 'none'],
    'courier_tracking_messages' => ['read' => 'admin', 'write' => 'none'],
    'webhook_logs' => $staffAll,
    'order_sms_jobs' => ['read' => 'none', 'write' => 'none'],
    'order_sms_dispatch_config' => ['read' => 'none', 'write' => 'none'],
    'sms_logs' => $staffAll,
    'fb_purchase_events' => $staffAll,
    'meta_event_log' => ['read' => 'staff', 'write' => 'none'],
    'meta_outbox' => ['read' => 'staff', 'write' => 'none'],

    // ---- team & permissions ----
    'permissions' => $adminAll,
    'role_permissions' => ['read' => 'staff', 'write' => 'admin'],
    'user_roles' => ['read' => 'staff', 'write' => 'admin'],
    'user_permissions' => ['read' => 'staff', 'write' => 'admin'],
    'team_profiles' => $adminAll,
    'activity_logs' => $staffAll + ['public_insert' => ['action' => ['required' => true, 'length' => [1, 200]]], 'anon_only_insert' => true],

    // ---- accounting ----
    'expense_categories' => $staffAll,
    'expenses' => $staffAll,
    'income_categories' => $staffAll,
    'incomes' => $staffAll,
];
