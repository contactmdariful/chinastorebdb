<?php

namespace App\Support\Rpc;

use App\Models\User;
use App\Support\Rest\Hooks\OrderTriggers;
use App\Support\Rest\Hooks\WriteHooks;
use App\Support\Rest\Policy;
use App\Support\Rest\RestError;
use App\Support\Rest\Values;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The Postgres functions the frontend calls through supabase.rpc(), ported line by line
 * (sources read from Supabase, Nov 2026). Each returns the same JSON the function returned.
 */
final class Functions
{
    public const NAMES = ['get_admin_auth_context', 'storefront_bootstrap', 'admin_dashboard_summary', 'public_order_number',
        'staff_product_costs', 'admin_list_review_phones', 'public_order_lookup_secure', 'confirm_incomplete_order',
        'staff_receive_return', 'record_return_inspection', 'staff_set_follow_up', 'admin_finance_report', 'admin_finance_series', 'admin_stock_count_apply', 'log_data_export', 'admin_finance_breakdown', 'admin_finance_closings', 'admin_finance_close', 'admin_order_finance', 'staff_set_courier_charge', 'admin_courier_payments', 'admin_orders_finance', 'admin_update_order_item_quantity', 'admin_undo_delivery', 'admin_update_order_item_price', 'admin_remove_order_item', 'public_add_to_recent_order', 'public_coupon_quote', 'public_offer_quote', 'public_order_bump', 'staff_order_risk', 'admin_risk_rules', 'admin_risk_rules_save', 'my_security', 'two_factor_begin', 'two_factor_confirm', 'two_factor_disable', 'admin_security_overview', 'admin_two_factor_reset', 'public_popups', 'public_popup_event', 'admin_popups', 'admin_popup_save', 'admin_coupons', 'admin_coupon_save', 'admin_offers', 'admin_offer_save', 'admin_meta_event_stats', 'admin_stock_held', 'admin_inventory', 'admin_stock_movements', 'admin_adjust_stock', 'admin_reserve_order_stock', 'admin_add_order_item', 'admin_stock_orders', 'admin_purge_orders', 'staff_order_return_requests', 'staff_set_return_request'];

    public function __construct(private readonly ?User $user) {}

    private function fail(string $message, string $code = 'P0001'): never
    {
        throw new RestError($code === '42501' ? ($this->user ? 403 : 401) : 400, $code, $message);
    }

    private function requireStaff(string $message = 'Not authorized', string $code = 'P0001'): void
    {
        if (! $this->user?->access()->isStaff()) {
            $this->fail($message, $code);
        }
    }

    private function now(): string
    {
        return now('UTC')->format('Y-m-d H:i:s.u');
    }

    /** Row → JSON values the way to_jsonb() renders them. */
    private function json(string $table, object|array $row, ?array $only = null): array
    {
        $out = [];
        foreach ((array) $row as $k => $v) {
            if ($only === null || in_array($k, $only, true)) {
                $out[$k] = Values::out($table, $k, $v);
            }
        }
        if ($only !== null) {
            $out = array_merge(array_flip($only), array_intersect_key($out, array_flip($only)));
        }

        return $out;
    }

    // ------------------------------------------------------------------------------------------

    public function get_admin_auth_context(array $a): array
    {
        $id = $a['_user_id'] ?? null;
        if (! $this->user || ! $id || $this->user->id !== $id) {
            return ['roles' => [], 'permissions' => []];
        }

        return $this->user->access()->toArray();
    }

    /** SECURITY INVOKER: site_settings follow the caller's read policy (anon sees only public keys). */
    public function storefront_bootstrap(array $a): array
    {
        $policy = new Policy($this->user?->access());
        $q = DB::table('site_settings as s')->where('s.key', '<>', 'meta_tracking_secrets');
        $policy->scopeRead('site_settings', $q, 's');
        $settings = $q->get(['s.key', 's.value'])->map(fn ($s) => ['key' => $s->key, 'value' => json_decode($s->value, true)])->all();

        $banners = DB::table('banners')->where('is_active', 1)->orderBy('sort_order')->get()
            ->map(fn ($b) => $this->json('banners', $b, ['id', 'title_en', 'subtitle_en', 'image_url', 'mobile_image_url', 'link_url', 'placement', 'sort_order', 'is_active', 'created_at', 'updated_at']))->all();

        $footers = DB::table('footer_settings')->get();
        $footer = match ($footers->count()) {
            0 => null,
            1 => $this->json('footer_settings', $footers[0], ['id', 'contact_phone', 'contact_email', 'contact_address', 'facebook_url', 'instagram_url',
                'youtube_url', 'tiktok_url', 'whatsapp_number', 'copyright_text_en', 'about_text_en', 'payment_methods', 'whatsapp_message', 'payment_image_url', 'design']),
            default => 'ambiguous',
        };

        $links = DB::table('footer_links')->where('is_active', 1)->orderBy('group_name_en')->orderBy('sort_order')->get()
            ->map(fn ($l) => $this->json('footer_links', $l, ['id', 'group_name_en', 'title_en', 'url', 'sort_order', 'is_active']))->all();

        $categories = DB::table('categories')->where('is_active', 1)->orderBy('sort_order')->get()
            ->map(fn ($c) => $this->json('categories', $c, ['id', 'name_en', 'slug', 'type', 'parent_id', 'image_url', 'is_active', 'sort_order',
                'created_at', 'updated_at', 'seo_title', 'seo_description', 'short_description']))->all();

        $sections = DB::table('homepage_sections')->orderBy('sort_order')->get()
            ->map(fn ($h) => $this->json('homepage_sections', $h, ['id', 'section_key', 'title_en', 'subtitle_en', 'is_visible', 'sort_order', 'settings']))->all();

        $menus = DB::table('menus')->where('location', 'header')->where('is_active', 1)->get();
        $menu = match ($menus->count()) {
            0 => null,
            1 => [
                'menu' => $this->json('menus', $menus[0]),
                'items' => DB::table('menu_items')->where('menu_id', $menus[0]->id)->where('is_active', 1)->orderBy('sort_order')->get()
                    ->map(fn ($i) => $this->json('menu_items', $i))->all(),
            ],
            default => 'ambiguous',
        };

        return [
            'site_settings' => $settings, 'banners' => $banners, 'footer_settings' => $footer, 'footer_links' => $links,
            'categories' => $categories, 'homepage_sections' => $sections, 'header_menu' => $menu,
        ];
    }

    public function admin_dashboard_summary(array $a): array
    {
        $this->requireStaff();
        $todayStart = Values::utc((string) ($a['_today_start'] ?? now('Asia/Dhaka')->startOfDay()->toIso8601String()));
        $sale = "'confirmed','shipped','delivered'";
        $today = DB::selectOne("select count(*) as n,
              coalesce(sum(case when status in ($sale) then total end), 0) as sales,
              coalesce(sum(case when status = 'delivered' then total end), 0) as delivered
            from orders where is_deleted = 0 and created_at >= ?", [$todayStart]);
        $agg = DB::selectOne("select count(*) as total,
              sum(status = 'pending') as pending, coalesce(sum(case when status = 'pending' then total end), 0) as pending_value,
              sum(status = 'confirmed') as confirmed, sum(status = 'shipped') as shipped, sum(status = 'delivered') as delivered,
              sum(status = 'cancelled') as cancelled, sum(status = 'returned') as returned, sum(status = 'abandoned') as abandoned,
              sum(is_flagged = 1) as flagged, coalesce(sum(case when status in ($sale) then total end), 0) as revenue,
              sum(status in ($sale)) as sale_count, sum(status <> 'abandoned') as new_orders
            from orders where is_deleted = 0");
        $n = fn ($v) => Values::number((string) ($v ?? 0));
        $i = fn ($v) => (int) ($v ?? 0);
        $saleCount = $i($agg->sale_count);
        $revenue = (string) $agg->revenue;

        return [
            'total' => $i($agg->total),
            'todayOrders' => $i($today->n),
            'todaySales' => $n($today->sales),
            'todayDeliveredRevenue' => $n($today->delivered),
            'pending' => $i($agg->pending),
            'pendingValue' => $n($agg->pending_value),
            'confirmed' => $i($agg->confirmed),
            'shipped' => $i($agg->shipped),
            'delivered' => $i($agg->delivered),
            'cancelled' => $i($agg->cancelled),
            'returned' => $i($agg->returned),
            'abandoned' => $i($agg->abandoned),
            'flagged' => $i($agg->flagged),
            'totalRevenue' => $n($revenue),
            'saleCount' => $saleCount,
            'aov' => $saleCount > 0 ? (int) round((float) $revenue / $saleCount) : 0,
            'conversionRate' => $i($agg->new_orders) > 0 ? (int) round($saleCount / $i($agg->new_orders) * 100) : 0,
            'products' => DB::table('products')->where('is_active', 1)->count(),
            'featuredProducts' => DB::table('products')->where('is_active', 1)->where('is_featured', 1)->count(),
            'customersTotal' => DB::table('customers')->where('is_deleted', 0)->count(),
            'customersToday' => DB::table('customers')->where('is_deleted', 0)->where('created_at', '>=', $todayStart)->count(),
            'customersBlocked' => DB::table('customers')->where('is_deleted', 0)->where('is_blocked', 1)->count(),
        ];
    }

    public function public_order_number(array $a): ?string
    {
        return DB::table('orders')->where('id', $a['_order_id'] ?? '')->where('is_deleted', 0)->value('order_number');
    }

    /**
     * "একই ডেলিভারিতে যোগ করুন" on the order-success page: the buyer adds a suggested product to the order
     * they just placed. Only within 30 minutes, only while the order is still pending and not booked with a
     * courier, only products suggested for something in the order, one line per product. The delivery
     * charge stays as it was. The order id (shown only to the buyer) is the key, as for the invoice link.
     */
    public function public_add_to_recent_order(array $a): array
    {
        $orderId = (string) ($a['_order_id'] ?? '');
        $productId = (string) ($a['_product_id'] ?? '');
        $qty = $a['_quantity'] ?? 1;
        $qty = is_int($qty) || (is_string($qty) && ctype_digit($qty)) ? (int) $qty : 0;
        if (! Str::isUuid($orderId) || ! Str::isUuid($productId) || $qty < 1 || $qty > 10) {
            $this->fail('Invalid request');
        }

        return DB::transaction(function () use ($orderId, $productId, $qty) {
            $o = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (! $o || $o->is_deleted || $o->status !== 'pending' || $o->consignment_id
                || strtotime((string) $o->created_at.' UTC') < time() - 30 * 60) {
                $this->fail('This order can no longer be changed');
            }
            $inOrder = DB::table('order_items')->where('order_id', $o->id)->pluck('product_id')->filter()->all();
            if (in_array($productId, $inOrder, true)) {
                $this->fail('Already in this order');
            }
            $suggested = [];
            foreach (DB::table('products')->whereIn('id', $inOrder)->pluck('cross_sell_ids') as $raw) {
                $ids = json_decode((string) $raw, true);
                $suggested = array_merge($suggested, is_array($ids) ? $ids : []);
            }
            if (! in_array($productId, $suggested, true)) {
                $this->fail('This product cannot be added here');
            }
            $p = DB::table('products')->where('id', $productId)->where('is_active', 1)->first(['id', 'name_en', 'price', 'compare_price', 'cost_price', 'extra_cost', 'quantity_tiers']);
            if (! $p) {
                $this->fail('Product unavailable');
            }
            $v = DB::table('product_variants')->where('product_id', $p->id)->orderBy('created_at')->lockForUpdate()->first(['id', 'stock', 'price', 'size_id']);
            if ($v && $v->size_id !== null) {
                $v->price = null; // no pack was picked here: the product's price applies
            }
            if ($v) {
                if ((int) $v->stock < $qty) {
                    $this->fail('Out of stock');
                }
                DB::table('product_variants')->where('id', $v->id)->update(['stock' => (int) $v->stock - $qty]);
                WriteHooks::afterWrite('product_variants');
            }
            $unit = \App\Support\Orders\VariantPricing::unitPaisa($p, $v, $qty);
            $row = ['order_id' => $o->id, 'product_id' => $p->id, 'product_name' => $p->name_en,
                'product_price' => number_format($unit / 100, 2, '.', ''), 'cost_price' => $p->cost_price, 'extra_cost' => $p->extra_cost,
                'size' => '', 'color' => null, 'quantity' => $qty, 'total' => number_format($unit * $qty / 100, 2, '.', '')];
            \App\Support\Db\Rows::insert('order_items', $row);
            $result = $this->recalcOrderTotals($o);
            DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'action' => 'order_upsell_added', 'entity_type' => 'order', 'entity_id' => $o->id,
                'details' => json_encode(['product' => $p->name_en, 'quantity' => $qty], JSON_UNESCAPED_UNICODE), 'created_at' => $this->now()]);

            return $result + ['product_name' => $p->name_en, 'unit_price' => round($unit / 100, 2)];
        });
    }

    /** Checkout shows the coupon from the ad link: what it takes off this subtotal (the server decides again at order time). */
    public function public_coupon_quote(array $a): array
    {
        $sub = is_numeric($a['_subtotal'] ?? null) ? max(0, (int) round((float) $a['_subtotal'] * 100)) : 0;
        $q = \App\Support\Orders\Coupons::quote(is_string($a['_code'] ?? null) ? $a['_code'] : null, $sub, false, is_string($a['_phone'] ?? null) ? $a['_phone'] : null);

        return ['valid' => $q['ok'], 'code' => $q['coupon']->code ?? \App\Support\Orders\Coupons::normalize($a['_code'] ?? ''),
            'discount' => round($q['discount_paisa'] / 100, 2), 'message' => $q['ok'] ? null : $q['message'], 'needs_phone' => $q['needs_phone'] ?? false, 'customer_rule' => $q['customer_rule'] ?? false];
    }

    /**
     * Checkout shows what the offer rules do to this cart: the discount, free delivery, and the next step to reach
     * ("৳300 more for free delivery"). Display only: the server decides again when the order is placed.
     */
    public function public_offer_quote(array $a): array
    {
        $sub = is_numeric($a['_subtotal'] ?? null) ? max(0, (int) round((float) $a['_subtotal'] * 100)) : 0;
        $zone = in_array($a['_zone'] ?? null, ['inside_dhaka', 'outside_dhaka'], true) ? $a['_zone'] : null;
        $lines = [];
        foreach (array_slice(is_array($a['_lines'] ?? null) ? $a['_lines'] : [], 0, 100) as $l) {
            if (is_array($l) && is_string($l['product_id'] ?? null) && is_numeric($l['unit_price'] ?? null) && is_numeric($l['quantity'] ?? null)) {
                $lines[] = ['product_id' => $l['product_id'], 'unit' => max(0, (int) round((float) $l['unit_price'] * 100)), 'qty' => max(0, (int) $l['quantity'])];
            }
        }
        $e = \App\Support\Orders\Offers::evaluate($sub, $zone, ($a['_has_coupon'] ?? false) === true, null, $lines);

        return ['discount' => round($e['discount_paisa'] / 100, 2), 'discount_name' => $e['discount_offer']->name ?? null,
            'free_shipping' => $e['free_shipping_offer'] !== null, 'free_shipping_name' => $e['free_shipping_offer']->name ?? null, 'next' => $e['next']];
    }

    /** The add-on checkout offers for this cart ("add this for ৳99"), or null. Display only: the server prices it again when the order is placed. */
    public function public_order_bump(array $a): ?array
    {
        $ids = array_values(array_filter(is_array($a['_product_ids'] ?? null) ? $a['_product_ids'] : [], fn ($i) => is_string($i) && Str::isUuid($i)));
        $sub = is_numeric($a['_subtotal'] ?? null) ? max(0, (int) round((float) $a['_subtotal'] * 100)) : 0;
        $b = \App\Support\Orders\Offers::bumpFor(array_slice($ids, 0, 100), $sub);
        if (! $b) {
            return null;
        }
        $img = DB::table('product_images')->where('product_id', $b['product']->id)->orderBy('sort_order')->value('image_url');

        return ['offer_id' => $b['offer']->id, 'product_id' => $b['product']->id, 'name' => $b['product']->name_en, 'image_url' => $img,
            'price' => round($b['price_paisa'] / 100, 2), 'regular_price' => round((float) $b['product']->price, 2),
            'headline' => \App\Support\Orders\Offers::config($b['offer'])['headline'] ?? ''];
    }

    /** Risk advice (green / yellow / red, reasons, what to do) for up to 100 orders: staff only, never shown to customers. */
    public function staff_order_risk(array $a): array
    {
        $this->requireStaff();

        return \App\Support\Orders\OrderRisk::forOrders(is_array($a['_order_ids'] ?? null) ? $a['_order_ids'] : []);
    }

    public function admin_risk_rules(array $a): array
    {
        $this->requireStaff();

        return \App\Support\Orders\OrderRisk::config();
    }

    public function admin_risk_rules_save(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->hasRole('admin', 'super_admin', 'manager')) {
            $this->fail('Only a manager or admin can change risk rules');
        }
        try {
            return \App\Support\Orders\OrderRisk::saveConfig(is_array($a['_rules'] ?? null) ? $a['_rules'] : []);
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Your own sign-in security: is two-step login on, and your latest sign-ins. */
    public function my_security(array $a): array
    {
        $this->requireStaff();
        $events = DB::table('login_events')->where('user_id', $this->user->id)->orderByDesc('created_at')->limit(15)->get(['outcome', 'ip', 'user_agent', 'created_at']);

        return ['two_factor' => \App\Support\Auth\TwoFactor::status($this->user), 'events' => $events->all()];
    }

    public function two_factor_begin(array $a): array
    {
        $this->requireStaff();
        try {
            return \App\Support\Auth\TwoFactor::begin($this->user, parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'Zabely');
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Confirms set-up; the recovery codes in the answer are shown once. */
    public function two_factor_confirm(array $a): array
    {
        $this->requireStaff();
        try {
            return ['recovery_codes' => \App\Support\Auth\TwoFactor::confirm($this->user, (string) ($a['_code'] ?? ''))];
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    /** Turns two-step login off for yourself: needs the password and a current code. */
    public function two_factor_disable(array $a): array
    {
        $this->requireStaff();
        if (! \App\Support\Auth\PasswordCheck::verify($this->user, (string) ($a['_password'] ?? ''))
            || ! \App\Support\Auth\TwoFactor::check($this->user, (string) ($a['_code'] ?? ''))) {
            $this->fail('Password or code is not right');
        }
        \App\Support\Auth\TwoFactor::disable($this->user);

        return ['enabled' => false];
    }

    /** Admins: who has two-step login, and the latest sign-in attempts (failures first matter, successes show new places). */
    public function admin_security_overview(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->hasRole('admin', 'super_admin')) {
            $this->fail('Only an admin can see this', '42501');
        }
        $staff = DB::table('users as u')->join('user_roles as r', 'r.user_id', '=', 'u.id')->groupBy('u.id', 'u.email', 'u.last_sign_in_at')
            ->selectRaw('u.id, u.email, u.last_sign_in_at, group_concat(distinct r.role) as roles')->orderBy('u.email')->get()
            ->map(fn ($u) => ['id' => $u->id, 'email' => $u->email, 'roles' => explode(',', (string) $u->roles), 'last_sign_in_at' => $u->last_sign_in_at,
                'two_factor' => \App\Support\Auth\TwoFactor::enabled($u->id)])->all();
        $since = now('UTC')->subDays(7)->format('Y-m-d H:i:s');
        $events = DB::table('login_events')->where('created_at', '>=', $since)->whereIn('user_id', array_column($staff, 'id'))
            ->orWhere(fn ($q) => $q->where('created_at', '>=', $since)->where('outcome', 'locked'))
            ->orderByDesc('created_at')->limit(60)->get(['email', 'outcome', 'ip', 'user_agent', 'created_at'])->all();
        $failed = DB::table('login_events')->where('created_at', '>=', $since)->whereIn('outcome', ['bad_password', 'bad_code', 'locked'])->count();

        return ['staff' => $staff, 'events' => $events, 'failed_7d' => $failed];
    }

    /** Admins: remove the two-step login of a staff member who lost their phone (they can set it up again). */
    public function admin_two_factor_reset(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->hasRole('admin', 'super_admin')) {
            $this->fail('Only an admin can do this', '42501');
        }
        $id = (string) ($a['_user_id'] ?? '');
        if (! Str::isUuid($id) || ! DB::table('users')->where('id', $id)->exists()) {
            $this->fail('Unknown user');
        }
        if ($id !== $this->user->id && DB::table('user_roles')->where('user_id', $id)->where('role', 'super_admin')->exists() && ! $this->user->access()->hasRole('super_admin')) {
            $this->fail('Only a super admin can reset a super admin', '42501');
        }
        \App\Support\Auth\TwoFactor::disable($id);

        return ['enabled' => false];
    }

    /** The popups the storefront may show now (the browser applies pages, audience, trigger and frequency). */
    public function public_popups(array $a): array
    {
        return array_map(fn ($p) => \App\Support\Popups::shape($p), \App\Support\Popups::active());
    }

    /** One view, click or close of a popup, counted per day. Anyone may send it; unknown ids are ignored. */
    public function public_popup_event(array $a): array
    {
        \App\Support\Popups::count((string) ($a['_popup_id'] ?? ''), (string) ($a['_event'] ?? ''));

        return ['ok' => true];
    }

    /** All popups with their counters for the last _days days. */
    public function admin_popups(array $a): array
    {
        $this->requireStaff();
        $days = max(1, min(365, (int) ($a['_days'] ?? 30)));
        $from = now('Asia/Dhaka')->subDays($days - 1)->format('Y-m-d');
        $stats = DB::table('popup_stats')->where('day', '>=', $from)->groupBy('popup_id')->selectRaw('popup_id, SUM(views) v, SUM(clicks) c, SUM(closes) x')->get()->keyBy('popup_id');
        $iso = fn ($t) => $t ? str_replace(' ', 'T', substr($t, 0, 19)).'Z' : null;

        return ['days' => $days, 'popups' => DB::table('popups')->orderByDesc('is_active')->orderByDesc('priority')->orderByDesc('created_at')->get()->map(fn ($p) => [
            'id' => $p->id, 'name' => $p->name, 'is_active' => (bool) $p->is_active, 'priority' => (int) $p->priority,
            'starts_at' => $iso($p->starts_at), 'ends_at' => $iso($p->ends_at), 'image_desktop' => $p->image_desktop, 'image_mobile' => $p->image_mobile,
            'alt_text' => $p->alt_text, 'link_url' => $p->link_url, 'rules' => json_decode((string) $p->rules, true) ?: [],
            'views' => (int) ($stats[$p->id]->v ?? 0), 'clicks' => (int) ($stats[$p->id]->c ?? 0), 'closes' => (int) ($stats[$p->id]->x ?? 0),
        ])->all()];
    }

    /** Create (no _id) or change a popup. Popups are switched off, not deleted, so the numbers stay. */
    public function admin_popup_save(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->hasRole('admin', 'super_admin', 'manager')) {
            $this->fail('Only a manager or admin can change popups');
        }
        $name = is_string($a['_name'] ?? null) ? trim($a['_name']) : '';
        if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
            $this->fail('Give the popup a name (2 to 120 characters)');
        }
        try {
            $rules = \App\Support\Popups::normalize(is_array($a['_rules'] ?? null) ? $a['_rules'] : []);
            $link = \App\Support\Popups::cleanLink($a['_link_url'] ?? null);
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
        $image = function ($v) {
            $v = is_string($v) ? trim($v) : '';

            return $v !== '' && strlen($v) <= 1000 && preg_match('#^(https?://|/)[^\s]+$#', $v) ? $v : null;
        };
        $time = function ($v) {
            $t = is_string($v) && $v !== '' ? strtotime($v) : false;

            return $t ? gmdate('Y-m-d H:i:s', $t) : null;
        };
        $row = ['name' => $name, 'is_active' => ($a['_is_active'] ?? true) !== false, 'priority' => max(-100, min(100, (int) ($a['_priority'] ?? 0))),
            'starts_at' => $time($a['_starts_at'] ?? null), 'ends_at' => $time($a['_ends_at'] ?? null),
            'image_desktop' => $image($a['_image_desktop'] ?? null), 'image_mobile' => $image($a['_image_mobile'] ?? null),
            'alt_text' => is_string($a['_alt_text'] ?? null) ? mb_substr(trim($a['_alt_text']), 0, 160) ?: null : null,
            'link_url' => $link, 'rules' => json_encode($rules), 'updated_at' => $this->now()];
        if ($row['starts_at'] && $row['ends_at'] && $row['ends_at'] <= $row['starts_at']) {
            $this->fail('The end must be after the start');
        }
        if ($row['is_active'] && ! $row['image_desktop'] && ! $row['image_mobile']) {
            $this->fail('Add a popup image before switching it on');
        }
        $id = is_string($a['_id'] ?? null) && Str::isUuid($a['_id']) ? $a['_id'] : null;
        if ($id) {
            if (! DB::table('popups')->where('id', $id)->update($row) && ! DB::table('popups')->where('id', $id)->exists()) {
                $this->fail('Popup not found');
            }
        } else {
            $id = (string) Str::uuid();
            DB::table('popups')->insert($row + ['id' => $id, 'created_at' => $this->now()]);
        }

        return ['success' => true, 'id' => $id];
    }

    /** The offer rules with how often each was used, the discount given, and the average order value with and without it (last _days days). */
    public function admin_offers(array $a): array
    {
        $this->requireStaff();
        $days = max(1, min(365, (int) ($a['_days'] ?? 30)));
        $from = now('UTC')->subDays($days)->format('Y-m-d H:i:s');
        $base = DB::table('orders')->where('is_deleted', 0)->where('status', '!=', 'abandoned')->where('created_at', '>=', $from);
        $usedIds = DB::table('offer_uses')->where('created_at', '>=', $from)->pluck('order_id')->all();
        $without = (clone $base)->whereNotIn('id', $usedIds ?: ['-'])->selectRaw('COUNT(*) n, AVG(total) aov')->first();
        $rules = DB::table('offers')->orderByDesc('is_active')->orderByDesc('priority')->orderByDesc('created_at')->get();
        $uses = DB::table('offer_uses as u')->join('orders as o', 'o.id', '=', 'u.order_id')->where('u.created_at', '>=', $from)->where('o.is_deleted', 0)
            ->groupBy('u.offer_id')->selectRaw('u.offer_id, COUNT(*) n, SUM(u.discount) given, AVG(o.total) aov, SUM(o.total) revenue')->get()->keyBy('offer_id');
        $iso = fn ($t) => $t ? str_replace(' ', 'T', substr($t, 0, 19)).'Z' : null;

        return ['days' => $days, 'baseline_aov' => $without->aov === null ? null : round((float) $without->aov, 2), 'offers' => $rules->map(fn ($o) => [
            'id' => $o->id, 'name' => $o->name, 'type' => $o->type, 'config' => \App\Support\Orders\Offers::config($o), 'is_active' => (bool) $o->is_active,
            'stack_coupon' => (bool) $o->stack_coupon, 'priority' => (int) $o->priority, 'starts_at' => $iso($o->starts_at), 'ends_at' => $iso($o->ends_at),
            'uses' => (int) ($uses[$o->id]->n ?? 0), 'discount_given' => round((float) ($uses[$o->id]->given ?? 0), 2),
            'revenue' => round((float) ($uses[$o->id]->revenue ?? 0), 2), 'aov' => isset($uses[$o->id]) ? round((float) $uses[$o->id]->aov, 2) : null,
        ])->all()];
    }

    /** Create (no _id) or change an offer rule. Rules are switched off, not deleted, so the history stays. */
    public function admin_offer_save(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->hasRole('admin', 'super_admin', 'manager')) {
            $this->fail('Only a manager or admin can change offers');
        }
        $name = is_string($a['_name'] ?? null) ? trim($a['_name']) : '';
        $type = (string) ($a['_type'] ?? '');
        if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
            $this->fail('Give the offer a name (2 to 120 characters)');
        }
        try {
            $config = \App\Support\Orders\Offers::normalize($type, is_array($a['_config'] ?? null) ? $a['_config'] : []);
        } catch (\InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
        $time = function ($v) {
            if (! is_string($v) || $v === '') {
                return null;
            }
            $t = strtotime($v);

            return $t ? gmdate('Y-m-d H:i:s', $t) : null;
        };
        $row = ['name' => $name, 'type' => $type, 'config' => json_encode($config), 'is_active' => ($a['_is_active'] ?? true) !== false,
            'stack_coupon' => ($a['_stack_coupon'] ?? false) === true, 'priority' => max(-100, min(100, (int) ($a['_priority'] ?? 0))),
            'starts_at' => $time($a['_starts_at'] ?? null), 'ends_at' => $time($a['_ends_at'] ?? null), 'updated_at' => $this->now()];
        if ($row['starts_at'] && $row['ends_at'] && $row['ends_at'] <= $row['starts_at']) {
            $this->fail('The end must be after the start');
        }
        $id = is_string($a['_id'] ?? null) && Str::isUuid($a['_id']) ? $a['_id'] : null;
        if ($id) {
            if (! DB::table('offers')->where('id', $id)->update($row) && ! DB::table('offers')->where('id', $id)->exists()) {
                $this->fail('Offer not found');
            }
        } else {
            $id = (string) Str::uuid();
            DB::table('offers')->insert($row + ['id' => $id, 'created_at' => $this->now()]);
        }

        return ['success' => true, 'id' => $id];
    }

    public function staff_order_return_requests(array $a): array
    {
        $this->requireStaff();
        $id = (string) ($a['_order_id'] ?? '');
        if (! Str::isUuid($id)) {
            return [];
        }

        return DB::table('return_requests')->where('order_id', $id)->orderByDesc('created_at')->get()->map(fn ($r) => [
            'id' => $r->id, 'reason' => $r->reason, 'details' => $r->details, 'status' => $r->status, 'staff_note' => $r->staff_note,
            'items' => $r->items ? json_decode($r->items, true) : [], 'created_at' => $r->created_at,
        ])->all();
    }

    public function staff_set_return_request(array $a): array
    {
        $this->requireStaff();
        $id = (string) ($a['_id'] ?? '');
        $to = (string) ($a['_status'] ?? '');
        $flow = ['requested' => ['approved', 'rejected'], 'approved' => ['received', 'rejected'], 'received' => ['refunded']];
        $r = Str::isUuid($id) ? DB::table('return_requests')->where('id', $id)->first() : null;
        if (! $r) {
            $this->fail('Return request not found');
        }
        if (! in_array($to, $flow[$r->status] ?? [], true)) {
            $this->fail('This request cannot move from '.$r->status.' to '.$to);
        }
        $note = trim((string) ($a['_note'] ?? ''));
        DB::table('return_requests')->where('id', $id)->update([
            'status' => $to, 'staff_note' => $note !== '' ? mb_substr($note, 0, 500) : $r->staff_note,
            'resolved_at' => in_array($to, ['rejected', 'refunded'], true) ? $this->now() : null, 'updated_at' => $this->now(),
        ]);

        return ['status' => $to];
    }

    public function admin_coupons(array $a): array
    {
        $this->requireStaff();

        return DB::table('coupons')->orderByDesc('created_at')->get()->map(fn ($c) => [
            'id' => $c->id, 'code' => $c->code, 'discount_type' => $c->discount_type, 'value' => (float) $c->value,
            'min_subtotal' => $c->min_subtotal === null ? null : (float) $c->min_subtotal, 'max_discount' => $c->max_discount === null ? null : (float) $c->max_discount,
            'starts_at' => $c->starts_at ? str_replace(' ', 'T', substr($c->starts_at, 0, 19)).'Z' : null,
            'ends_at' => $c->ends_at ? str_replace(' ', 'T', substr($c->ends_at, 0, 19)).'Z' : null,
            'usage_limit' => $c->usage_limit === null ? null : (int) $c->usage_limit, 'used_count' => (int) $c->used_count,
            'is_active' => (bool) $c->is_active, 'note' => $c->note,
            'first_order_only' => (bool) $c->first_order_only, 'per_customer_limit' => $c->per_customer_limit === null ? null : (int) $c->per_customer_limit,
            'customer_phone' => $c->customer_phone,
            'orders' => DB::table('orders')->where(fn ($q) => $q->where('discount_note', 'Coupon '.$c->code)->orWhere('discount_note', 'like', 'Coupon '.$c->code.' + %'))->where('is_deleted', 0)->count(),
        ])->all();
    }

    /** Create (no _id) or change a coupon. */
    public function admin_coupon_save(array $a): array
    {
        $this->requireStaff();
        $code = \App\Support\Orders\Coupons::normalize($a['_code'] ?? '');
        $type = $a['_discount_type'] ?? '';
        $value = is_numeric($a['_value'] ?? null) ? round((float) $a['_value'], 2) : -1;
        if (strlen($code) < 3 || strlen($code) > 40) {
            $this->fail('Code: 3 to 40 letters or numbers');
        }
        if (! in_array($type, ['percent', 'fixed'], true) || $value <= 0 || ($type === 'percent' && $value > 90)) {
            $this->fail('Discount: percent 1–90, or a taka amount above 0');
        }
        $num = fn ($v) => is_numeric($v) && (float) $v > 0 ? round((float) $v, 2) : null;
        $time = function ($v) {
            if (! is_string($v) || $v === '') {
                return null;
            }
            $t = strtotime($v);

            return $t ? gmdate('Y-m-d H:i:s', $t) : null;
        };
        $customerPhone = null;
        if (is_string($a['_customer_phone'] ?? null) && trim($a['_customer_phone']) !== '') {
            $customerPhone = \App\Support\Orders\Coupons::normalizePhone($a['_customer_phone']);
            if (! preg_match('/^8801[3-9][0-9]{8}$/', $customerPhone)) {
                $this->fail('Customer phone: a Bangladesh mobile number like 01712345678');
            }
        }
        $row = ['code' => $code, 'discount_type' => $type, 'value' => $value, 'min_subtotal' => $num($a['_min_subtotal'] ?? null),
            'max_discount' => $num($a['_max_discount'] ?? null), 'starts_at' => $time($a['_starts_at'] ?? null), 'ends_at' => $time($a['_ends_at'] ?? null),
            'usage_limit' => is_numeric($a['_usage_limit'] ?? null) && (int) $a['_usage_limit'] > 0 ? (int) $a['_usage_limit'] : null,
            'is_active' => ($a['_is_active'] ?? true) !== false, 'note' => is_string($a['_note'] ?? null) ? mb_substr($a['_note'], 0, 500) : null,
            'first_order_only' => ($a['_first_order_only'] ?? false) === true,
            'per_customer_limit' => is_numeric($a['_per_customer_limit'] ?? null) && (int) $a['_per_customer_limit'] > 0 ? (int) $a['_per_customer_limit'] : null,
            'customer_phone' => $customerPhone,
            'updated_at' => $this->now()];
        $id = is_string($a['_id'] ?? null) && Str::isUuid($a['_id']) ? $a['_id'] : null;
        $taken = DB::table('coupons')->where('code', $code)->when($id, fn ($q) => $q->where('id', '!=', $id))->exists();
        if ($taken) {
            $this->fail('This code already exists');
        }
        if ($id) {
            DB::table('coupons')->where('id', $id)->update($row);
        } else {
            $id = (string) Str::uuid();
            DB::table('coupons')->insert($row + ['id' => $id, 'created_at' => $this->now()]);
        }

        return ['success' => true, 'id' => $id, 'code' => $code];
    }

    public function staff_product_costs(array $a): array
    {
        $this->requireStaff('not authorized', '42501');
        $ids = $a['_product_ids'] ?? null;

        return DB::table('products')->when(is_array($ids), fn (Builder $q) => $q->whereIn('id', $ids))->get(['id', 'cost_price', 'extra_cost'])
            ->map(fn ($p) => ['product_id' => $p->id, 'cost_price' => $p->cost_price === null ? null : Values::number((string) $p->cost_price),
                'extra_cost' => $p->extra_cost === null ? null : Values::number((string) $p->extra_cost)])->all();
    }

    public function admin_list_review_phones(array $a): array
    {
        if (! $this->user?->access()->hasRole('super_admin', 'admin')) {
            $this->fail('not authorized', '42501');
        }

        return DB::table('product_reviews')->get(['id', 'customer_phone'])->map(fn ($r) => (array) $r)->all();
    }

    public function public_order_lookup_secure(array $a): ?array
    {
        $n = ltrim(trim((string) ($a['_order_number'] ?? '')), '#');
        $key = $a['_access_key'] ?? null;
        if ($n === '' || ! $key || ! Str::isUuid((string) $key)) {
            return null;
        }
        $o = DB::table('orders')->where('id', $key)->where('order_number', $n)->where('is_deleted', 0)->first();
        if (! $o) {
            return null;
        }
        $items = DB::table('order_items as oi')->where('oi.order_id', $o->id)->orderBy('oi.created_at')->get()
            ->map(fn ($oi) => $this->json('order_items', $oi, ['id', 'product_id', 'product_name', 'product_price', 'regular_price', 'size', 'color', 'quantity', 'total', 'created_at'])
                + ['product_image' => DB::table('product_images')->where('product_id', $oi->product_id)->orderBy('sort_order')->value('image_url')])->all();

        return [
            'order' => $this->json('orders', $o, ['id', 'order_number', 'status', 'payment_status', 'shipping_zone', 'shipping_cost', 'subtotal', 'total',
                'discount_amount', 'discount_note', 'customer_name', 'customer_phone', 'customer_address', 'notes', 'consignment_id', 'tracking_code',
                'requires_advance_payment', 'advance_payment_status', 'advance_payment_amount', 'created_at', 'updated_at']),
            'items' => $items,
            'courier_name' => $o->courier_id ? DB::table('couriers')->where('id', $o->courier_id)->value('name') : null,
        ];
    }

    /** Turn an Incomplete (abandoned) order into a confirmed order from its saved cart, taking stock. */
    public function confirm_incomplete_order(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            $o = DB::table('orders')->where('id', $a['_order_id'] ?? '')->lockForUpdate()->first();
            if (! $o || $o->is_deleted) {
                $this->fail('Order unavailable or in Trash');
            }
            if ($o->status === 'confirmed') {
                return ['success' => true, 'idempotent' => true];
            }
            if ($o->status !== 'abandoned') {
                $this->fail('Only incomplete orders can be confirmed here');
            }
            $meta = json_decode((string) $o->notes, true);
            if (! is_array($meta) && $o->notes !== null && $o->notes !== '') {
                throw new RestError(400, '22P02', 'invalid input syntax for type json');
            }
            $items = $meta['cart_data'] ?? null;
            if (! is_array($items) || ! array_is_list($items) || count($items) === 0) {
                $this->fail('Missing cart details; review this order before confirming');
            }
            if (DB::table('order_items')->where('order_id', $o->id)->exists()) {
                $this->fail('Existing order items require review before confirmation');
            }
            $subtotal = '0';
            foreach ($items as $i) {
                $qty = isset($i['quantity']) ? (int) $i['quantity'] : null;
                if ($qty === null || $qty < 1) {
                    $this->fail('Invalid quantity');
                }
                $pid = $i['productId'] ?? $i['product_id'] ?? null;
                $p = $pid ? DB::table('products')->where('id', $pid)->sharedLock()->first() : null;
                if (! $p) {
                    $this->fail('Product unavailable');
                }
                $price = (isset($i['price']) && $i['price'] !== '') ? (string) $i['price'] : (string) $p->price;
                if (bccomp($price, '0', 2) < 0) {
                    $this->fail('Invalid price');
                }
                $color = ($i['color'] ?? $i['colorName'] ?? null) ?: null;
                $size = (string) ($i['size'] ?? '');
                $v = DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')
                    ->where('pv.product_id', $p->id)
                    ->where(fn ($q) => $color === null ? $q->whereNull('pv.color_id') : $q->whereRaw('lower(c.name) = lower(?)', [$color]))
                    ->where(fn ($q) => $size === '' ? $q->whereNull('pv.size_id') : $q->where('s.name', $size))
                    ->orderBy('pv.created_at')->lockForUpdate()->first(['pv.id', 'pv.stock']);
                if ($v) {
                    if ($v->stock < $qty) {
                        $this->fail("Insufficient stock for {$p->name_en}");
                    }
                    DB::table('product_variants')->where('id', $v->id)->decrement('stock', $qty);
                    WriteHooks::afterUpdate('product_variants', [], []);
                } elseif (DB::table('product_variants')->where('product_id', $p->id)->exists()) {
                    $this->fail("Select a valid size/color for {$p->name_en}");
                }
                $line = bcmul($price, (string) $qty, 2);
                DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'product_id' => $p->id, 'product_name' => $p->name_en,
                    'product_price' => $price, 'cost_price' => $p->cost_price, 'extra_cost' => $p->extra_cost ?? null,
                    'regular_price' => ($p->compare_price ?? null) !== null && (float) $p->compare_price > (float) $price ? $p->compare_price : null, 'size' => $size, 'color' => $color, 'quantity' => $qty, 'total' => $line]);
                $subtotal = bcadd($subtotal, $line, 2);
            }
            WriteHooks::afterWrite('product_variants');

            $allFree = \App\Support\Orders\Shipping::freeDeliveryEnabled() && DB::table('order_items as oi')->leftJoin('products as p', 'p.id', '=', 'oi.product_id')
                ->where('oi.order_id', $o->id)->where(fn ($q) => $q->whereNull('p.free_shipping')->orWhere('p.free_shipping', 0))->doesntExist();
            $ship = $allFree ? '0' : (string) $o->shipping_cost;
            $total = bcsub(bcadd($subtotal, $ship, 2), (string) ($o->discount_amount ?? '0'), 2);
            $recovery = array_merge(json_decode((string) ($o->recovery_metadata ?? '{}'), true) ?: [], $meta);
            $note = trim((string) ($meta['customer_note'] ?? ''));
            $changes = ['status' => 'confirmed', 'subtotal' => $subtotal, 'shipping_cost' => $ship,
                'total' => bccomp($total, '0', 2) < 0 ? '0' : $total, 'recovery_metadata' => json_encode($recovery, JSON_UNESCAPED_UNICODE),
                'notes' => $note === '' ? null : $note, 'updated_at' => $this->now()];
            $old = (array) $o;
            WriteHooks::beforeUpdate('orders', $old, $changes);
            DB::table('orders')->where('id', $o->id)->update($changes);
            WriteHooks::afterUpdate('orders', $old, $changes);
            DB::table('abandoned_checkouts')->where('converted_order_id', $o->id)->update(['recovered' => 1]);
            DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->user->id, 'action' => 'confirm_incomplete_order',
                'entity_type' => 'order', 'entity_id' => $o->id, 'details' => json_encode(['order_number' => $o->order_number])]);

            return ['success' => true, 'idempotent' => false];
        });
    }

    /**
     * Order page − / + on an item (before shipping). Stock moves with the change; subtotal/total follow.
     * Incomplete orders keep their cart in notes.cart_data (item key "abandoned-<index>").
     */
    public function admin_update_order_item_quantity(array $a): array
    {
        $this->requireStaff();
        $qty = $a['_quantity'] ?? null;
        if (! is_int($qty) && ! (is_string($qty) && ctype_digit($qty))) {
            $this->fail('Invalid quantity');
        }
        $qty = (int) $qty;
        if ($qty < 1 || $qty > 1000) {
            $this->fail('Invalid quantity');
        }
        $orderId = (string) ($a['_order_id'] ?? '');
        $key = (string) ($a['_item_key'] ?? '');

        return DB::transaction(function () use ($orderId, $key, $qty) {
            $o = Str::isUuid($orderId) ? DB::table('orders')->where('id', $orderId)->lockForUpdate()->first() : null;
            if (! $o || $o->is_deleted) {
                $this->fail('Order unavailable');
            }
            if (! in_array($o->status, ['abandoned', 'pending', 'confirmed'], true)) {
                $this->fail('Quantity can only be changed before shipping');
            }
            $old = (array) $o;
            $total = fn (string $sub, string $ship) => max(0.0, (float) bcsub(bcadd($sub, $ship, 2), (string) ($o->discount_amount ?? '0'), 2));

            if ($o->status === 'abandoned') {
                $meta = json_decode((string) $o->notes, true);
                $cart = is_array($meta) ? ($meta['cart_data'] ?? null) : null;
                $idx = preg_match('/^abandoned-(\d+)$/', $key, $m) ? (int) $m[1] : -1;
                if (! is_array($cart) || ! isset($cart[$idx])) {
                    $this->fail('Item not found');
                }
                $cart[$idx]['quantity'] = $qty;
                $sub = '0';
                $allFree = \App\Support\Orders\Shipping::freeDeliveryEnabled();
                foreach ($cart as $e) {
                    $sub = bcadd($sub, bcmul((string) ($e['price'] ?? 0), (string) (int) ($e['quantity'] ?? 0), 2), 2);
                    $pid = $e['productId'] ?? $e['product_id'] ?? null;
                    $allFree = $allFree && $pid && Str::isUuid((string) $pid) && (bool) DB::table('products')->where('id', $pid)->value('free_shipping');
                }
                $ship = $allFree ? '0' : (string) $o->shipping_cost;
                $meta['cart_data'] = $cart;
                $changes = ['notes' => json_encode($meta, JSON_UNESCAPED_UNICODE), 'subtotal' => $sub, 'shipping_cost' => $ship, 'total' => $total($sub, $ship), 'updated_at' => $this->now()];
            } else {
                $item = Str::isUuid($key) ? DB::table('order_items')->where('id', $key)->where('order_id', $o->id)->lockForUpdate()->first() : null;
                if (! $item) {
                    $this->fail('Item not found');
                }
                $diff = $qty - (int) $item->quantity;
                if ($diff !== 0) {
                    $v = $this->itemVariant($item);
                    if ($v) {
                        if ($diff > 0 && $v->stock < $diff) {
                            $this->fail("Only {$v->stock} in stock");
                        }
                        DB::table('product_variants')->where('id', $v->id)->update(['stock' => max(0, (int) $v->stock - $diff)]);
                        WriteHooks::afterWrite('product_variants');
                    }
                    DB::table('order_items')->where('id', $item->id)->update(['quantity' => $qty, 'total' => bcmul((string) $item->product_price, (string) $qty, 2)]);
                }

                return $this->recalcOrderTotals($o);
            }
            WriteHooks::beforeUpdate('orders', $old, $changes);
            DB::table('orders')->where('id', $o->id)->update($changes);
            WriteHooks::afterUpdate('orders', $old, $changes);

            return ['success' => true, 'subtotal' => round((float) $changes['subtotal'], 2)];
        });
    }

    /** Stock row an order item draws from (size/color match, else the product's plain variant), locked. */
    private function itemVariant(object $item): ?object
    {
        return \App\Support\Orders\OrderStock::variantFor($item, true);
    }

    /** Subtotal from the items, free delivery when every product ships free, total after discount. */
    private function recalcOrderTotals(object $o): array
    {
        $old = (array) $o;
        $sub = (string) DB::table('order_items')->where('order_id', $o->id)->sum('total');
        $allFree = \App\Support\Orders\Shipping::freeDeliveryEnabled() && DB::table('order_items as oi')->leftJoin('products as p', 'p.id', '=', 'oi.product_id')
            ->where('oi.order_id', $o->id)->where(fn ($q) => $q->whereNull('p.free_shipping')->orWhere('p.free_shipping', 0))->doesntExist();
        $ship = $allFree ? '0' : (string) $o->shipping_cost;
        $total = max(0.0, (float) bcsub(bcadd($sub, $ship, 2), (string) ($o->discount_amount ?? '0'), 2));
        $changes = ['subtotal' => $sub, 'shipping_cost' => $ship, 'total' => $total, 'updated_at' => $this->now()];
        WriteHooks::beforeUpdate('orders', $old, $changes);
        DB::table('orders')->where('id', $o->id)->update($changes);
        WriteHooks::afterUpdate('orders', $old, $changes);

        return ['success' => true, 'subtotal' => round((float) $sub, 2), 'total' => $total];
    }

    /** Order item the staff may still change: order not deleted, not shipped, not booked with a courier. */
    private function editableItem(array $a): array
    {
        $orderId = (string) ($a['_order_id'] ?? '');
        $itemId = (string) ($a['_item_id'] ?? '');
        $o = Str::isUuid($orderId) ? DB::table('orders')->where('id', $orderId)->lockForUpdate()->first() : null;
        if (! $o || $o->is_deleted) {
            $this->fail('Order unavailable');
        }
        if (! in_array($o->status, ['pending', 'confirmed'], true) || $o->consignment_id) {
            $this->fail('Items can only be changed before the courier is booked');
        }
        $item = Str::isUuid($itemId) ? DB::table('order_items')->where('id', $itemId)->where('order_id', $o->id)->lockForUpdate()->first() : null;
        if (! $item) {
            $this->fail('Item not found');
        }

        return [$o, $item];
    }

    /** Quick edit: change one item's unit price (a special price for this customer). */
    public function admin_update_order_item_price(array $a): array
    {
        $this->requireStaff();
        $price = $a['_price'] ?? null;
        if (! is_numeric($price) || (float) $price < 0 || (float) $price > 10000000) {
            $this->fail('Invalid price');
        }
        $price = number_format((float) $price, 2, '.', '');

        return DB::transaction(function () use ($a, $price) {
            [$o, $item] = $this->editableItem($a);
            DB::table('order_items')->where('id', $item->id)->update(['product_price' => $price, 'total' => bcmul($price, (string) $item->quantity, 2)]);
            OrderTriggers::event($o->id, 'item_price_changed', 'product_price', $item->product_price, $price, 'admin', $this->user->id, ['item' => $item->product_name]);

            return $this->recalcOrderTotals($o);
        });
    }

    /** Quick edit: take an item off the order; its stock goes back. The last item cannot be removed. */
    public function admin_remove_order_item(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            [$o, $item] = $this->editableItem($a);
            if (DB::table('order_items')->where('order_id', $o->id)->count() <= 1) {
                $this->fail('An order needs at least one item');
            }
            if ($v = $this->itemVariant($item)) {
                DB::table('product_variants')->where('id', $v->id)->update(['stock' => (int) $v->stock + (int) $item->quantity]);
                WriteHooks::afterWrite('product_variants');
            }
            DB::table('order_items')->where('id', $item->id)->delete();
            OrderTriggers::event($o->id, 'item_removed', null, $item->product_name.' x'.$item->quantity, null, 'admin', $this->user->id);

            return $this->recalcOrderTotals($o);
        });
    }

    /**
     * "Not delivered yet — undo": a parcel marked Delivered by mistake while the courier still has it.
     * Admin only, within 7 days of the mistake. Puts back the status and payment status from before,
     * clears the delivery date so earnings are not counted, and lets courier sync update the order again.
     */
    public function admin_undo_delivery(array $a): array
    {
        $acc = $this->user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin')) {
            $this->fail('Only an admin can undo a delivery', '42501');
        }
        $reason = trim((string) ($a['_reason'] ?? ''));
        if (mb_strlen($reason) > 300) {
            $this->fail('Reason is too long (max 300 characters)');
        }

        return DB::transaction(function () use ($a, $reason) {
            $id = (string) ($a['_order_id'] ?? '');
            $o = Str::isUuid($id) ? DB::table('orders')->where('id', $id)->lockForUpdate()->first() : null;
            if (! $o || $o->is_deleted) {
                $this->fail('Order unavailable or in Trash');
            }
            if ($o->status !== 'delivered') {
                $this->fail('Only a delivered order can be undone');
            }
            $ev = DB::table('order_events')->where('order_id', $o->id)->where('field', 'status')->where('new_value', 'delivered')
                ->orderByDesc('created_at')->first(['old_value', 'created_at']);
            if (! $ev || ! in_array($ev->old_value, ['shipped', 'partial_delivered'], true)) {
                $this->fail('Cannot find the status before delivery');
            }
            if (\Carbon\CarbonImmutable::parse($ev->created_at, 'UTC')->lt(now('UTC')->subDays(7))) {
                $this->fail('Delivery was recorded more than 7 days ago');
            }
            $pay = DB::table('order_events')->where('order_id', $o->id)->where('field', 'payment_status')->where('new_value', $o->payment_status)
                ->where('created_at', '>=', \Carbon\CarbonImmutable::parse($ev->created_at, 'UTC')->subMinute()->format('Y-m-d H:i:s.u'))
                ->orderByDesc('created_at')->value('old_value');
            $changes = ['status' => $ev->old_value, 'delivered_at' => null, 'updated_at' => $this->now()];
            if ($pay !== null) {
                $changes['payment_status'] = $pay;
            }
            if ($o->courier_charge_source === null || $o->courier_charge_source === 'payment') {
                $changes['cod_collected'] = null;
            }
            $old = (array) $o;
            WriteHooks::beforeUpdate('orders', $old, $changes);
            DB::table('orders')->where('id', $o->id)->update($changes);
            WriteHooks::afterUpdate('orders', $old, $changes);
            OrderTriggers::event($o->id, 'delivery_undone', 'status', 'delivered', $ev->old_value, 'admin', $this->user->id,
                ['reason' => $reason !== '' ? $reason : 'Marked delivered by mistake', 'payment_status' => $changes['payment_status'] ?? $o->payment_status]);

            return ['success' => true, 'status' => $ev->old_value, 'payment_status' => $changes['payment_status'] ?? $o->payment_status];
        });
    }

    /**
     * Meta events per Dhaka hour of one day (default today) from meta_event_log, next to the orders that came in,
     * so a sudden drop in PageView / ViewContent / OrderPlaced is visible at a glance. Counts only.
     */
    public function admin_meta_event_stats(array $a): array
    {
        $this->requireStaff();
        $day = is_string($a['_day'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $a['_day']) ? $a['_day'] : now('Asia/Dhaka')->format('Y-m-d');
        $from = \Illuminate\Support\Carbon::parse($day.' 00:00:00', 'Asia/Dhaka')->utc();
        $to = $from->copy()->addDay();
        $range = [$from->format('Y-m-d H:i:s'), $to->format('Y-m-d H:i:s')];
        $hour = 'hour(date_add(created_at, interval 6 hour))';
        $events = DB::table('meta_event_log')->whereBetween('created_at', $range)
            ->where('test_mode', 0)->whereIn('source', ['browser', 'server'])
            ->selectRaw("$hour h, event_name, source, sum(success = 1) sent, sum(coalesce(success, 0) = 0) not_sent,
                sum(success = 1 and event_url like '/product/%') product_page, sum(success = 1 and has_fbc = 1) with_fbc,
                sum(success = 1 and has_ipv6 = 1) with_ipv6, sum(success = 1 and has_fbc is not null) flagged")
            ->groupBy('h', 'event_name', 'source')->get()
            ->map(fn ($r) => ['hour' => (int) $r->h, 'event' => $r->event_name, 'source' => $r->source, 'sent' => (int) $r->sent, 'not_sent' => (int) $r->not_sent,
                'product_page' => (int) $r->product_page, 'with_fbc' => (int) $r->with_fbc, 'with_ipv6' => (int) $r->with_ipv6, 'flagged' => (int) $r->flagged])->all();
        $orders = DB::table('orders')->whereBetween('created_at', $range)->where('is_deleted', 0)
            ->selectRaw("$hour h, sum(status <> 'abandoned') orders, sum(status = 'abandoned') incomplete")
            ->groupBy('h')->get()
            ->map(fn ($r) => ['hour' => (int) $r->h, 'orders' => (int) $r->orders, 'incomplete' => (int) $r->incomplete])->all();

        return ['day' => $day, 'events' => $events, 'orders' => $orders,
            'waiting' => DB::table('meta_event_queue')->count(),
            'last_sent_at' => DB::table('meta_event_log')->where('success', 1)->max('created_at')];
    }

    private function requireAccounting(): void
    {
        $acc = $this->user?->access();
        if (! $acc || ! ($acc->hasRole('super_admin', 'admin') || $acc->can('accounting.view'))) {
            $this->fail('Not allowed to see accounts', '42501');
        }
    }

    /** Profit for a Dhaka-day range: earned on delivery, real courier charges, returns as losses (OrderFinance). */
    public function admin_finance_report(array $a): array
    {
        $this->requireAccounting();
        $day = fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        $from = $day($a['_from'] ?? null) ?? now('Asia/Dhaka')->startOfMonth()->toDateString();
        $to = $day($a['_to'] ?? null) ?? now('Asia/Dhaka')->toDateString();
        if ($from > $to) {
            [$from, $to] = [$to, $from];
        }

        return \App\Support\Finance\OrderFinance::report($from, $to, (bool) ($a['_with_orders'] ?? false));
    }

    /** Day / week / month rows of the same profit numbers, with a total row (Reports → Profit & Loss). */
    public function admin_finance_series(array $a): array
    {
        $this->requireAccounting();
        $day = fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        $to = $day($a['_to'] ?? null) ?? now('Asia/Dhaka')->toDateString();
        $from = $day($a['_from'] ?? null) ?? now('Asia/Dhaka')->startOfMonth()->toDateString();

        return \App\Support\Finance\OrderFinance::series(min($from, $to), max($from, $to), (string) ($a['_by'] ?? 'day'));
    }

    /** Products, ads or courier money for a range (Reports pages). */
    public function admin_finance_breakdown(array $a): array
    {
        $this->requireAccounting();
        $day = fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        $from = $day($a['_from'] ?? null) ?? now('Asia/Dhaka')->startOfMonth()->toDateString();
        $to = $day($a['_to'] ?? null) ?? now('Asia/Dhaka')->toDateString();
        if ($from > $to) {
            [$from, $to] = [$to, $from];
        }
        $kind = (string) ($a['_kind'] ?? '');

        return match ($kind) {
            'products' => \App\Support\Finance\OrderFinance::products($from, $to),
            'ads' => \App\Support\Finance\OrderFinance::ads($from, $to),
            'courier' => \App\Support\Finance\OrderFinance::courier($from, $to),
            default => $this->fail('Unknown report', '22023'),
        };
    }

    /** Closed months, newest first (month, net profit, who and when). */
    public function admin_finance_closings(array $a): array
    {
        $this->requireAccounting();
        $rows = DB::table('finance_closings')->orderByDesc('month')->limit(60)->get();
        $names = DB::table('users')->whereIn('id', $rows->pluck('closed_by')->filter()->all())->pluck('email', 'id');

        return $rows->map(fn ($r) => ['month' => $r->month, 'net_profit' => (float) $r->net_profit, 'closed_at' => $r->closed_at, 'closed_by' => $names[$r->closed_by] ?? null,
            'snapshot' => json_decode((string) $r->snapshot, true)])->all();
    }

    /** Close a finished month (keeps its numbers as they are now) or reopen it. Admins only; both are written to the activity log. */
    public function admin_finance_close(array $a): array
    {
        $acc = $this->user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin')) {
            $this->fail('Only an admin can close a month', '42501');
        }
        $month = (string) ($a['_month'] ?? '');
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) {
            $this->fail('Month must look like 2026-11', '22023');
        }
        $first = $month.'-01';
        $last = \Carbon\CarbonImmutable::parse($first, 'Asia/Dhaka')->endOfMonth()->format('Y-m-d');
        $log = fn (string $action) => DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->user->id, 'action' => $action,
            'entity_type' => 'finance_month', 'details' => json_encode(['month' => $month])]);

        if (($a['_reopen'] ?? false) === true) {
            DB::table('finance_closings')->where('month', $month)->delete();
            $log('finance_month_reopened');

            return ['month' => $month, 'closed' => false];
        }
        if ($last >= now('Asia/Dhaka')->toDateString()) {
            $this->fail('A month can be closed only after its last day', '22023');
        }
        $report = \App\Support\Finance\OrderFinance::report($first, $last);
        $report['courier'] = \App\Support\Finance\OrderFinance::courier($first, $last);
        $row = ['snapshot' => json_encode($report, JSON_UNESCAPED_UNICODE), 'net_profit' => $report['net_profit'], 'closed_by' => $this->user->id, 'closed_at' => now('UTC')->format('Y-m-d H:i:s')];
        DB::table('finance_closings')->updateOrInsert(['month' => $month], $row);
        $log('finance_month_closed');

        return ['month' => $month, 'closed' => true, 'net_profit' => $report['net_profit']];
    }

    /** Money breakdown of one order (order details). */
    /** Steadfast payouts read from its API, newest first. */
    public function admin_courier_payments(array $a): array
    {
        $this->requireAccounting();
        $num = fn ($v) => round((float) $v, 2);

        return DB::table('courier_payments')->orderByDesc('paid_at')->orderByDesc('requested_at')->limit(200)->get()
            ->map(fn ($p) => ['payment_id' => $p->payment_id, 'method' => $p->method, 'status' => $p->status, 'amount' => $num($p->amount),
                'due_bills' => $num($p->due_bills), 'charges' => $num($p->charges), 'total' => $num($p->total), 'parcels' => (int) $p->parcels,
                'matched_orders' => (int) $p->matched_orders, 'requested_at' => $p->requested_at, 'paid_at' => $p->paid_at, 'synced_at' => $p->synced_at])->all();
    }

    /** Money rows for a page of the order list (up to 200 ids). */
    public function admin_orders_finance(array $a): array
    {
        $this->requireAccounting();
        $ids = array_values(array_unique(array_filter((array) ($a['_order_ids'] ?? []), fn ($v) => is_string($v) && \Illuminate\Support\Str::isUuid($v))));
        if (! $ids) {
            return [];
        }
        if (count($ids) > 200) {
            $this->fail('Too many orders', '22023');
        }

        return \App\Support\Finance\OrderFinance::rows(fn ($q) => $q->whereIn('o.id', $ids));
    }

    public function admin_order_finance(array $a): array
    {
        $this->requireAccounting();
        $rows = \App\Support\Finance\OrderFinance::rows(fn ($q) => $q->where('o.id', $a['_order_id'] ?? ''));
        if (! $rows) {
            $this->fail('Order not found');
        }

        return $rows[0];
    }

    /** Staff types the courier's actual charge (and optionally COD charge / cash collected) for one order. */
    public function staff_set_courier_charge(array $a): array
    {
        $this->requireAccounting();
        $num = function ($v, string $label) {
            if ($v === null || $v === '') {
                return null;
            }
            if (! is_numeric($v) || (float) $v < 0 || (float) $v > 100000) {
                $this->fail("Invalid $label");
            }

            return round((float) $v, 2);
        };
        $o = DB::table('orders')->where('id', $a['_order_id'] ?? '')->first();
        if (! $o || $o->is_deleted) {
            $this->fail('Order unavailable or in Trash');
        }
        $changes = ['courier_charge' => $num($a['_courier_charge'] ?? null, 'courier charge'), 'courier_charge_source' => 'manual', 'updated_at' => $this->now()];
        if ($changes['courier_charge'] === null) {
            $changes['courier_charge_source'] = null;
        }
        if (array_key_exists('_cod_charge', $a)) {
            $changes['cod_charge'] = $num($a['_cod_charge'], 'COD charge');
        }
        if (array_key_exists('_cod_collected', $a)) {
            $changes['cod_collected'] = $num($a['_cod_collected'], 'collected amount');
        }
        DB::table('orders')->where('id', $o->id)->update($changes);
        DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'event_type' => 'courier_charge_set', 'field' => 'courier_charge',
            'old_value' => $o->courier_charge, 'new_value' => $changes['courier_charge'], 'source' => 'staff', 'actor_id' => $this->user->id, 'created_at' => $this->now()]);

        return \App\Support\Finance\OrderFinance::rows(fn ($q) => $q->where('o.id', $o->id))[0];
    }

    /** Follow-up reasons staff can pick (the order stays Pending). */
    public const FOLLOW_UP_REASONS = ['no_answer', 'busy', 'switched_off', 'call_back', 'other'];

    /**
     * Move a Pending or Incomplete order to Follow-up calls (with the next call time) or back to New (_follow_up_at null, _clear true).
     * Only changes call_status / follow_up_at / follow_up_note, never the status; logs an order event.
     */
    public function staff_set_follow_up(array $a): array
    {
        $this->requireStaff();
        if (! $this->user->access()->can('orders.edit') && ! $this->user->access()->hasRole('admin')) {
            $this->fail('Not allowed to edit orders', '42501');
        }
        $clear = (bool) ($a['_clear'] ?? false);
        $reason = $a['_reason'] ?? null;
        $note = trim((string) ($a['_note'] ?? ''));
        $at = null;
        if (! $clear) {
            if (! in_array($reason, self::FOLLOW_UP_REASONS, true)) {
                $this->fail('Choose why the order needs a follow-up call');
            }
            try {
                $at = \Carbon\CarbonImmutable::parse((string) ($a['_follow_up_at'] ?? ''))->utc();
            } catch (\Throwable) {
                $this->fail('Choose when to call again');
            }
            if ($at->lt(now('UTC')->subMinutes(5)) || $at->gt(now('UTC')->addDays(60))) {
                $this->fail('The next call must be within the next 60 days');
            }
            if (mb_strlen($note) > 500) {
                $this->fail('Note is too long (max 500 characters)');
            }
        }

        return DB::transaction(function () use ($a, $clear, $reason, $note, $at) {
            $o = DB::table('orders')->where('id', $a['_order_id'] ?? '')->lockForUpdate()->first();
            if (! $o || $o->is_deleted) {
                $this->fail('Order unavailable or in Trash');
            }
            if (! in_array($o->status, ['pending', 'abandoned'], true)) {
                $this->fail('Only pending or incomplete orders can be moved to follow-up');
            }
            $changes = $clear
                ? ['call_status' => null, 'follow_up_at' => null, 'follow_up_note' => null]
                : ['call_status' => 'waiting_for_call', 'follow_up_at' => $at->format('Y-m-d H:i:s.u'),
                    'follow_up_note' => trim(str_replace('_', ' ', $reason).($note !== '' ? " — $note" : ''))];
            $changes['updated_at'] = $this->now();
            $old = (array) $o;
            WriteHooks::beforeUpdate('orders', $old, $changes);
            DB::table('orders')->where('id', $o->id)->update($changes);
            WriteHooks::afterUpdate('orders', $old, $changes);
            DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'event_type' => $clear ? 'follow_up_cleared' : 'follow_up_scheduled',
                'field' => 'call_status', 'old_value' => $o->call_status, 'new_value' => $changes['call_status'], 'source' => 'staff',
                'actor_id' => $this->user->id, 'details' => json_encode($clear ? new \stdClass : ['reason' => $reason, 'note' => $note, 'follow_up_at' => $at->toIso8601ZuluString()], JSON_UNESCAPED_UNICODE),
                'created_at' => $this->now()]);

            return ['success' => true, 'call_status' => $changes['call_status'],
                'follow_up_at' => $changes['follow_up_at'] ? Values::out('orders', 'follow_up_at', $changes['follow_up_at']) : null];
        });
    }

    public function record_return_inspection(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            $orderId = $a['_order_id'] ?? '';
            if (! DB::table('orders')->where('id', $orderId)->where('status', 'returned')->lockForUpdate()->exists()) {
                $this->fail('Only returned orders can be inspected');
            }

            return $this->inspect($orderId, $a['_items'] ?? null);
        });
    }

    public function staff_receive_return(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            $orderId = $a['_order_id'] ?? '';
            $o = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            if (! $o) {
                $this->fail('Order not found');
            }
            if ($o->return_status === 'inspected') {
                $this->fail('Return already received for this order');
            }
            if (! (in_array($o->status, ['partial_delivered', 'returned'], true) || ($o->status === 'cancelled' && ($o->consignment_id !== null || $o->stock_out_at !== null) && $o->stock_released_at === null))) {
                $this->fail('Only partial delivered, courier-cancelled or returned orders can be received back');
            }
            // A partial delivery stays Partial Delivered (the cash it collected is still income); only the goods come back.
            if (! in_array($o->status, ['returned', 'partial_delivered'], true)) {
                $old = (array) $o;
                $changes = ['status' => 'returned', 'updated_at' => $this->now()];
                WriteHooks::beforeUpdate('orders', $old, $changes);
                DB::table('orders')->where('id', $o->id)->update($changes);
                WriteHooks::afterUpdate('orders', $old, $changes);
                OrderTriggers::event($o->id, 'return_received', null, null, null, 'admin', $this->user->id, ['previous_status' => $o->status]);
            }

            return $this->inspect($o->id, $a['_items'] ?? null) + ['previous_status' => $o->status];
        });
    }

    /** Shared body of record_return_inspection: good items back to stock once per order item. */
    private function inspect(string $orderId, mixed $items): array
    {
        if (! is_array($items) || ! array_is_list($items)) {
            $this->fail('Invalid items');
        }
        $restocked = 0;
        foreach ($items as $i) {
            $oi = DB::table('order_items')->where('id', $i['order_item_id'] ?? '')->where('order_id', $orderId)->first();
            if (! $oi) {
                $this->fail('Item not in this order');
            }
            if (DB::table('return_inspections')->where('order_item_id', $oi->id)->exists()) {
                continue;
            }
            $good = (int) ($i['good_qty'] ?? 0);
            $bad = (int) ($i['damaged_qty'] ?? 0);
            if ($good < 0 || $bad < 0 || $good + $bad > $oi->quantity) {
                $this->fail("Invalid quantities for {$oi->product_name}");
            }
            $vid = null;
            if ($good > 0) {
                $v = DB::table('product_variants as pv')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')
                    ->where('pv.product_id', $oi->product_id)
                    ->where(fn ($q) => $q->where(fn ($x) => $x->whereNull('pv.color_id')->whereRaw('? is null', [$oi->color]))
                        ->orWhereRaw('lower(c.name) = lower(?)', [$oi->color])->orWhereNull('pv.color_id'))
                    ->where(fn ($q) => $q->whereRaw("coalesce(?, '') = ''", [$oi->size])->orWhere('s.name', $oi->size)->orWhereNull('pv.size_id'))
                    ->orderByRaw('(lower(c.name) = lower(?)) is null, (lower(c.name) = lower(?)) desc', [$oi->color, $oi->color])->orderBy('pv.created_at')
                    ->lockForUpdate()->first(['pv.id', 'pv.stock']);
                if ($v) {
                    $vid = $v->id;
                    $onHand = (int) $v->stock + (\App\Support\Orders\OrderStock::heldByVariant()[$v->id] ?? 0);
                    $number = DB::table('orders')->where('id', $orderId)->value('order_number');
                    \App\Support\Orders\Inventory::log($v->id, $oi->product_id, $onHand, $onHand + $good, 'returned', $number ? "Order #$number" : null, $this->user->id);
                    DB::table('product_variants')->where('id', $v->id)->increment('stock', $good);
                    $restocked += $good;
                }
            }
            DB::table('return_inspections')->insert(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'order_item_id' => $oi->id,
                'good_qty' => $good, 'damaged_qty' => $bad, 'note' => ($i['note'] ?? '') === '' ? null : $i['note'],
                'restocked' => (int) ($good > 0 && $vid !== null), 'inspected_by' => $this->user->id]);
        }
        if ($restocked > 0) {
            WriteHooks::afterUpdate('product_variants', [], []);
            WriteHooks::afterWrite('product_variants');
        }
        $old = (array) DB::table('orders')->where('id', $orderId)->first();
        $changes = ['return_status' => 'inspected', 'updated_at' => $this->now()];
        DB::table('orders')->where('id', $orderId)->update($changes);
        WriteHooks::afterUpdate('orders', $old, $changes);
        OrderTriggers::event($orderId, 'return_inspected', null, null, null, 'admin', $this->user->id, ['restocked' => $restocked]);
        if (($old['status'] ?? null) === 'partial_delivered') {
            OrderTriggers::event($orderId, 'return_received', null, null, null, 'admin', $this->user->id, ['previous_status' => 'partial_delivered', 'restocked' => $restocked, 'collected' => $old['cod_collected'] ?? null]);
        }

        return ['success' => true, 'restocked' => $restocked];
    }

    /** Inventory page: units still on the shelf but promised to orders the courier has not picked up yet. */
    public function admin_stock_held(array $a): array
    {
        $this->requireStaff();
        $out = [];
        foreach (\App\Support\Orders\OrderStock::heldByVariant() as $variantId => $units) {
            $out[] = ['variant_id' => $variantId, 'held' => $units];
        }

        return $out;
    }

    public function admin_inventory(array $a): array
    {
        $this->requireStaff();

        return \App\Support\Orders\Inventory::overview();
    }

    public function admin_stock_movements(array $a): array
    {
        $this->requireStaff();
        $variant = is_string($a['_variant_id'] ?? null) && Str::isUuid($a['_variant_id']) ? $a['_variant_id'] : null;

        return \App\Support\Orders\Inventory::movements($variant, (int) ($a['_limit'] ?? 200));
    }

    public function admin_adjust_stock(array $a): array
    {
        $this->requireStaff();
        $out = \App\Support\Orders\Inventory::adjust((string) ($a['_variant_id'] ?? ''), (string) ($a['_mode'] ?? ''), (int) ($a['_quantity'] ?? -1),
            (string) ($a['_reason'] ?? ''), isset($a['_notes']) ? (string) $a['_notes'] : null, $this->user->id);
        if (is_string($out)) {
            $this->fail($out);
        }

        return $out;
    }

    /** Inventory page "দেখুন": the orders behind one number. */
    public function admin_stock_orders(array $a): array
    {
        $this->requireStaff();
        $kind = (string) ($a['_kind'] ?? '');
        if (! in_array($kind, ['pending', 'confirmed', 'in_courier', 'returning'], true)) {
            $this->fail('Unknown list');
        }

        return \App\Support\Orders\Inventory::orders((string) ($a['_variant_id'] ?? ''), $kind);
    }

    /**
     * A staff-made order reserves all its units in one locked step, or none. The page saves the order as
     * "nothing reserved" (stock_released_at set); this clears that mark, so it can only happen once.
     */
    public function admin_reserve_order_stock(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            $id = (string) ($a['_order_id'] ?? '');
            $o = Str::isUuid($id) ? DB::table('orders')->where('id', $id)->lockForUpdate()->first() : null;
            if (! $o || $o->is_deleted || $o->status !== 'pending' || $o->stock_out_at !== null || $o->stock_released_at === null) {
                $this->fail('Order unavailable');
            }
            if (($short = \App\Support\Orders\OrderStock::shortage($o->id)) !== null) {
                $this->fail("Not enough stock: $short");
            }
            \App\Support\Orders\OrderStock::reserve($o->id);
            DB::table('orders')->where('id', $o->id)->update(['stock_released_at' => null]);

            return ['success' => true];
        });
    }

    /** Staff adds a product to a Pending/Confirmed order before booking: its units are reserved with it. */
    public function admin_add_order_item(array $a): array
    {
        $this->requireStaff();

        return DB::transaction(function () use ($a) {
            $id = (string) ($a['_order_id'] ?? '');
            $o = Str::isUuid($id) ? DB::table('orders')->where('id', $id)->lockForUpdate()->first() : null;
            if (! $o || $o->is_deleted) {
                $this->fail('Order unavailable');
            }
            if (! in_array($o->status, ['pending', 'confirmed'], true) || $o->consignment_id) {
                $this->fail('Items can only be changed before the courier is booked');
            }
            $qty = (int) ($a['_quantity'] ?? 0);
            if ($qty < 1 || $qty > 1000) {
                $this->fail('Invalid quantity');
            }
            $p = Str::isUuid((string) ($a['_product_id'] ?? '')) ? DB::table('products')->where('id', $a['_product_id'])->first() : null;
            if (! $p) {
                $this->fail('Product not found');
            }
            $item = (object) ['product_id' => $p->id, 'size' => (string) ($a['_size'] ?? ''), 'color' => ($a['_color'] ?? '') !== '' ? $a['_color'] : null];
            // An order that holds nothing (released) takes nothing for the new line either.
            $v = \App\Support\Orders\OrderStock::variantFor($item, true);
            if ($v && \App\Support\Orders\OrderStock::isHeld((array) $o)) {
                if ((int) $v->stock < $qty) {
                    $this->fail("Only {$v->stock} in stock");
                }
                DB::table('product_variants')->where('id', $v->id)->update(['stock' => (int) $v->stock - $qty]);
                WriteHooks::afterWrite('product_variants');
            }
            $unitPrice = ($v && $v->price !== null && (float) $v->price > 0) ? (string) $v->price : (string) $p->price;
            DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'product_id' => $p->id, 'product_name' => $p->name_en,
                'product_price' => $unitPrice, 'quantity' => $qty, 'size' => $item->size, 'color' => $item->color,
                'total' => bcmul($unitPrice, (string) $qty, 2), 'cost_price' => $p->cost_price, 'extra_cost' => $p->extra_cost]);
            OrderTriggers::event($o->id, 'item_added', null, $p->name_en.' x'.$qty, null, 'admin', $this->user->id);

            return $this->recalcOrderTotals($o);
        });
    }

    /**
     * Stock count: staff count what is physically there (units waiting for courier pickup included) and the
     * differences are written in one go. Each line carries what the screen showed as "expected"; if the stock
     * moved since (an order, a return), that line is skipped so a fresh count is never applied on stale numbers.
     * Super Admin, Admin and Manager only. Every change is in the stock history as reason "stock_count".
     */
    public function admin_stock_count_apply(array $a): array
    {
        $acc = $this->user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin', 'manager')) {
            $this->fail('Only Super Admin, Admin or Manager can apply a stock count', '42501');
        }
        $lines = $a['_lines'] ?? null;
        if (! is_array($lines) || $lines === [] || count($lines) > 500) {
            $this->fail('Send between 1 and 500 counted lines');
        }
        $note = trim((string) ($a['_note'] ?? ''));
        $note = 'Stock count'.($note !== '' ? ': '.mb_substr($note, 0, 200) : '');

        return DB::transaction(function () use ($lines, $note) {
            $applied = [];
            $skipped = [];
            $seen = [];
            $heldAll = \App\Support\Orders\OrderStock::heldByVariant();
            foreach ($lines as $l) {
                $l = is_array($l) ? $l : [];
                $id = (string) ($l['variant_id'] ?? '');
                $counted = $l['counted'] ?? null;
                $expected = $l['expected'] ?? null;
                if (! Str::isUuid($id) || isset($seen[$id]) || ! is_numeric($counted) || (int) $counted != $counted || (int) $counted < 0 || (int) $counted > 1000000
                    || ! is_numeric($expected) || (int) $expected != $expected) {
                    $this->fail('A counted line is not valid');
                }
                $seen[$id] = true;
                $v = DB::table('product_variants')->where('id', $id)->lockForUpdate()->first(['id', 'product_id', 'stock']);
                if (! $v) {
                    $skipped[] = ['variant_id' => $id, 'reason' => 'missing'];

                    continue;
                }
                $held = $heldAll[$id] ?? 0;
                if ((int) $v->stock + $held !== (int) $expected) {
                    $skipped[] = ['variant_id' => $id, 'reason' => 'changed', 'now' => (int) $v->stock + $held];

                    continue;
                }
                $new = max(0, (int) $counted - $held);
                if ($new === (int) $v->stock) {
                    continue;
                }
                DB::table('product_variants')->where('id', $id)->update(['stock' => $new]);
                \App\Support\Orders\Inventory::log($id, $v->product_id, (int) $v->stock + $held, $new + $held, 'stock_count', $note, $this->user->id);
                $applied[] = ['variant_id' => $id, 'change' => $new - (int) $v->stock];
            }

            return ['applied' => $applied, 'skipped' => $skipped];
        });
    }

    /**
     * Customer-data downloads (CSV / PDF with names and phone numbers) are logged before they happen: who, which
     * report, how many rows. Needs the "data.export" permission (Admin and Manager by default). If this call fails,
     * the screen does not export, so there is no download without a log line.
     */
    public function log_data_export(array $a): array
    {
        $acc = $this->user?->access();
        if (! $acc || ! $acc->isStaff()) {
            $this->fail('Not authorized', '42501');
        }
        if (! $acc->can('data.export')) {
            $this->fail('You do not have permission to download customer data', '42501');
        }
        $kind = (string) ($a['_kind'] ?? '');
        if (! preg_match('/^[a-z0-9-]{1,40}$/', $kind)) {
            $this->fail('Unknown export');
        }
        $rows = max(0, min(10_000_000, (int) ($a['_rows'] ?? 0)));
        DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->user->id, 'action' => 'data_export', 'entity_type' => 'export', 'entity_id' => $kind,
            'details' => json_encode(['kind' => $kind, 'rows' => $rows]), 'ip_address' => request()->ip(), 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);

        return ['ok' => true];
    }

    /**
     * Trash → delete for good (Super Admin, Admin, Manager). Only orders the courier never picked up: Incomplete,
     * Pending, Confirmed, cancelled before pickup. A booked parcel must be cancelled first. Held stock goes back.
     * Customer order/cancel counts are left as they are, so fraud checks still see the history.
     */
    public function admin_purge_orders(array $a): array
    {
        $acc = $this->user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin', 'manager')) {
            $this->fail('Only Super Admin, Admin or Manager can delete orders for good', '42501');
        }
        $ids = $a['_order_ids'] ?? null;
        if (! is_array($ids) || $ids === [] || count($ids) > 200) {
            $this->fail('Select between 1 and 200 orders');
        }
        $ids = array_values(array_unique(array_filter(array_map('strval', $ids), fn ($id) => Str::isUuid($id))));
        $deleted = [];
        $skipped = [];
        foreach ($ids as $id) {
            DB::transaction(function () use ($id, &$deleted, &$skipped) {
                $o = DB::table('orders')->where('id', $id)->lockForUpdate()->first();
                if (! $o) {
                    return;
                }
                $row = (array) $o;
                $wentOut = DB::table('order_events')->where('order_id', $id)->where('field', 'status')
                    ->whereIn('new_value', \App\Support\Orders\OrderStock::OUT)->exists()
                    || DB::table('courier_status_events')->where('order_id', $id)->where('result', 'applied')
                        ->whereIn('target_status', \App\Support\Orders\OrderStock::OUT)->exists();
                $paid = DB::table('payments')->where('order_id', $id)->whereIn('status', ['paid', 'completed', 'success'])->exists()
                    || DB::table('order_advance_payments')->where('order_id', $id)->whereNotIn('verification_status', ['rejected'])->exists();
                $why = \App\Support\Orders\OrderStock::purgeBlock($row, $wentOut, $paid);
                if ($why !== null) {
                    $skipped[] = ['id' => $id, 'order_number' => $o->order_number, 'reason' => $why];

                    return;
                }
                $units = \App\Support\Orders\OrderStock::isHeld($row)
                    ? \App\Support\Orders\OrderStock::release($id) : 0;
                DB::table('abandoned_checkouts')->where('converted_order_id', $id)->update(['converted_order_id' => null]);
                DB::table('order_advance_payments')->where('order_id', $id)->delete();
                DB::table('orders')->where('id', $id)->delete(); // items, events, courier rows cascade
                DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->user->id, 'action' => 'order_purged',
                    'entity_type' => 'order', 'entity_id' => $id, 'details' => json_encode(['order_number' => $o->order_number, 'status' => $o->status,
                        'customer_phone' => $o->customer_phone, 'total' => $o->total, 'stock_returned' => $units], JSON_UNESCAPED_UNICODE),
                    'created_at' => $this->now()]);
                $deleted[] = ['id' => $id, 'order_number' => $o->order_number, 'stock_returned' => $units];
            });
        }
        if ($deleted !== []) {
            WriteHooks::afterWrite('orders');
        }

        return ['deleted' => $deleted, 'skipped' => $skipped];
    }
}
