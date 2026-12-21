<?php

namespace App\Support\Rest\Hooks;

use Illuminate\Support\Facades\DB;

/**
 * Replacements for Supabase database triggers, run inside the write transaction.
 * Table-specific triggers (orders, stock, …) register here as they are ported.
 */
final class WriteHooks
{
    /** Tables whose changes bump public.storefront_revision (Supabase trigger list). */
    public const STOREFRONT_TABLES = ['products', 'product_images', 'product_variants', 'product_categories', 'product_specifications',
        'product_reviews', 'categories', 'brands', 'colors', 'sizes', 'banners', 'menus', 'menu_items', 'footer_links',
        'footer_settings', 'homepage_sections', 'static_pages', 'site_settings', 'theme_settings', 'payment_methods'];

    /** @var array<string, array<string, list<callable>>> */
    private static array $hooks = [];

    private static array $touched = [];

    public static function on(string $table, string $event, callable $fn): void
    {
        self::$hooks[$table][$event][] = $fn;
    }

    private static function run(string $table, string $event, array &...$args): void
    {
        foreach (self::$hooks[$table][$event] ?? [] as $fn) {
            $fn(...$args);
        }
    }

    public static function beforeInsert(string $table, array &$row): void
    {
        self::run($table, 'beforeInsert', $row);
    }

    public static function afterInsert(string $table, array $row): void
    {
        self::run($table, 'afterInsert', $row);
        self::$touched[$table] = true;
    }

    public static function beforeUpdate(string $table, array $old, array &$changes): void
    {
        self::run($table, 'beforeUpdate', $old, $changes);
    }

    public static function afterUpdate(string $table, array $old, array $changes): void
    {
        self::run($table, 'afterUpdate', $old, $changes);
        self::$touched[$table] = true;
    }

    public static function beforeDelete(string $table, array $old): void
    {
        self::run($table, 'beforeDelete', $old);
        self::$touched[$table] = true;
    }

    /** End of a write statement: bump the storefront revision once if public data changed. */
    public static function afterWrite(string $table): void
    {
        if (! empty(self::$touched[$table]) && in_array($table, self::STOREFRONT_TABLES, true)) {
            DB::table('storefront_revision')->where('id', 1)->update(['rev' => DB::raw('rev + 1'), 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        }
        unset(self::$touched[$table]);
    }

    public static function reset(): void
    {
        self::$hooks = [];
        self::$touched = [];
    }
}
