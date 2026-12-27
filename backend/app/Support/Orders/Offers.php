<?php

namespace App\Support\Orders;

use Illuminate\Support\Facades\DB;

/**
 * Offer rules decided on the server, in whole paisa like the coupons:
 *  - cart_discount: tiers on the items' subtotal, e.g. 2000+ → 5% off, 3500+ → 8% off (the best one that fits applies).
 *  - free_shipping: delivery is free from a subtotal, for every area or one of them.
 *  - order_bump: one extra product offered at checkout for a special price ("add this for ৳99"), added only when the customer ticks it.
 *  - buy_x_get_y: buy N of a product, get M of a product free or at a percent off (BOGO, "buy 2 get 1 free").
 *  - bundle: a set of products (with quantities) sold together for one price.
 * The checkout only displays what quote() says; PlaceStorefrontOrder calls the same code when the order is placed.
 */
final class Offers
{
    public const TYPES = ['cart_discount', 'free_shipping', 'order_bump', 'buy_x_get_y', 'bundle'];

    /** @return list<object> active rules (switched on, inside their dates), best priority first */
    public static function active(): array
    {
        $now = now('UTC')->format('Y-m-d H:i:s');

        return DB::table('offers')->where('is_active', 1)
            ->where(fn ($q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now))
            ->orderByDesc('priority')->orderBy('created_at')->get()->all();
    }

    /**
     * Checks and cleans one rule's settings from the admin form. Throws InvalidArgumentException with a plain message.
     *
     * @return array the config to store
     */
    public static function normalize(string $type, array $in): array
    {
        if ($type === 'free_shipping') {
            $min = is_numeric($in['min'] ?? null) ? round((float) $in['min'], 2) : 0.0;
            if ($min < 1 || $min > 10_000_000) {
                throw new \InvalidArgumentException('Free delivery: enter the subtotal (in taka) from which delivery is free');
            }
            $zone = in_array($in['zone'] ?? 'all', ['all', 'inside_dhaka', 'outside_dhaka'], true) ? $in['zone'] ?? 'all' : 'all';

            return ['min' => $min, 'zone' => $zone];
        }
        if ($type === 'buy_x_get_y' || $type === 'bundle') {
            return self::normalizeLines($type, $in);
        }
        if ($type === 'order_bump') {
            $pid = is_string($in['product_id'] ?? null) ? strtolower(trim($in['product_id'])) : '';
            $product = preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $pid)
                ? DB::table('products')->where('id', $pid)->where('is_active', 1)->first(['id', 'price']) : null;
            if (! $product) {
                throw new \InvalidArgumentException('Choose an active product for the add-on');
            }
            if (DB::table('product_variants')->where('product_id', $pid)->count() > 1) {
                throw new \InvalidArgumentException('The add-on product must not need a size or colour pick (one variant at most)');
            }
            $price = is_numeric($in['price'] ?? null) ? round((float) $in['price'], 2) : 0.0;
            if ($price < 1 || $price > 10_000_000) {
                throw new \InvalidArgumentException('Enter the special price (in taka) of the add-on');
            }
            $min = is_numeric($in['min'] ?? null) && (float) $in['min'] > 0 ? round((float) $in['min'], 2) : 0.0;
            $headline = is_string($in['headline'] ?? null) ? mb_substr(trim($in['headline']), 0, 90) : '';

            return ['product_id' => $pid, 'price' => $price, 'min' => $min, 'headline' => $headline];
        }
        if ($type !== 'cart_discount') {
            throw new \InvalidArgumentException('Unknown offer type');
        }
        $tiers = [];
        foreach (is_array($in['tiers'] ?? null) ? $in['tiers'] : [] as $t) {
            $t = is_array($t) ? $t : [];
            $min = is_numeric($t['min'] ?? null) ? round((float) $t['min'], 2) : 0.0;
            $kind = ($t['kind'] ?? '') === 'amount' ? 'amount' : 'percent';
            $value = is_numeric($t['value'] ?? null) ? round((float) $t['value'], 2) : 0.0;
            if ($min < 1 || $value <= 0) {
                throw new \InvalidArgumentException('Every step needs a subtotal and a discount above 0');
            }
            if ($kind === 'percent' && $value > 90) {
                throw new \InvalidArgumentException('A percent discount can be 90% at most');
            }
            if ($kind === 'amount' && $value >= $min) {
                throw new \InvalidArgumentException('A taka discount must be less than the subtotal it needs');
            }
            $tiers[(string) $min] = ['min' => $min, 'kind' => $kind, 'value' => $value];
        }
        if ($tiers === [] || count($tiers) > 6) {
            throw new \InvalidArgumentException('Add 1 to 6 steps');
        }
        usort($tiers, fn ($a, $b) => $a['min'] <=> $b['min']);
        $max = is_numeric($in['max_discount'] ?? null) && (float) $in['max_discount'] > 0 ? round((float) $in['max_discount'], 2) : null;

        return ['tiers' => $tiers, 'max_discount' => $max];
    }

    private static function activeProduct(mixed $id): ?string
    {
        $id = is_string($id) ? strtolower(trim($id)) : '';
        if (! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $id)) {
            return null;
        }

        return DB::table('products')->where('id', $id)->where('is_active', 1)->exists() ? $id : null;
    }

    private static function normalizeLines(string $type, array $in): array
    {
        $qty = fn ($v) => is_numeric($v) && (int) $v >= 1 && (int) $v <= 20 ? (int) $v : null;
        if ($type === 'buy_x_get_y') {
            $buy = self::activeProduct($in['buy_product_id'] ?? null);
            $get = self::activeProduct($in['get_product_id'] ?? null);
            $buyQty = $qty($in['buy_qty'] ?? null);
            $getQty = $qty($in['get_qty'] ?? null);
            $percent = is_numeric($in['percent'] ?? 100) ? round((float) ($in['percent'] ?? 100), 2) : 0.0;
            if (! $buy || ! $get) {
                throw new \InvalidArgumentException('Choose active products for "buy" and "get"');
            }
            if (! $buyQty || ! $getQty) {
                throw new \InvalidArgumentException('Quantities must be between 1 and 20');
            }
            if ($percent <= 0 || $percent > 100) {
                throw new \InvalidArgumentException('The discount on the free item must be between 1% and 100%');
            }

            return ['buy_product_id' => $buy, 'buy_qty' => $buyQty, 'get_product_id' => $get, 'get_qty' => $getQty, 'percent' => $percent];
        }
        $items = [];
        foreach (is_array($in['items'] ?? null) ? $in['items'] : [] as $row) {
            $row = is_array($row) ? $row : [];
            $pid = self::activeProduct($row['product_id'] ?? null);
            $q = $qty($row['qty'] ?? null);
            if (! $pid || ! $q) {
                throw new \InvalidArgumentException('Every bundle line needs an active product and a quantity (1 to 20)');
            }
            if (isset($items[$pid])) {
                throw new \InvalidArgumentException('A product can be in the bundle only once: raise its quantity instead');
            }
            $items[$pid] = ['product_id' => $pid, 'qty' => $q];
        }
        if (count($items) < 1 || count($items) > 5 || array_sum(array_column($items, 'qty')) < 2) {
            throw new \InvalidArgumentException('A bundle needs 2 to 5 items in total (up to 5 different products)');
        }
        $price = is_numeric($in['price'] ?? null) ? round((float) $in['price'], 2) : 0.0;
        if ($price < 1 || $price > 10_000_000) {
            throw new \InvalidArgumentException('Enter the bundle price (in taka)');
        }

        return ['items' => array_values($items), 'price' => $price];
    }

    public static function config(object $offer): array
    {
        $c = json_decode((string) $offer->config, true);

        return is_array($c) ? $c : [];
    }

    private static function tierPaisa(array $tier, int $subtotal, ?float $max): int
    {
        $d = $tier['kind'] === 'percent'
            ? (int) floor($subtotal * min(90.0, (float) $tier['value']) / 100 / 100) * 100 // whole taka, like coupons
            : (int) round((float) $tier['value'] * 100);
        if ($max !== null) {
            $d = min($d, (int) round($max * 100));
        }

        return max(0, min($d, $subtotal));
    }

    /**
     * What the offers do to this cart.
     *
     * @param  bool  $hasCoupon  an ad-link coupon already takes money off: only offers marked "may stack" add a discount
     * @return array{discount_paisa: int, discount_offer: ?object, free_shipping_offer: ?object, next: ?array{kind: string, remaining: float, reward: string}}
     */
    public static function evaluate(int $subtotalPaisa, ?string $zone, bool $hasCoupon = false, ?array $rules = null, array $lines = []): array
    {
        $best = 0;
        $bestOffer = null;
        $free = null;
        $next = null; // the nearest step the customer has not reached yet
        $consider = function (int $minPaisa, string $kind, string $reward) use (&$next, $subtotalPaisa) {
            $remaining = $minPaisa - $subtotalPaisa;
            if ($remaining > 0 && ($next === null || $remaining < (int) round($next['remaining'] * 100))) {
                $next = ['kind' => $kind, 'remaining' => round($remaining / 100, 2), 'reward' => $reward];
            }
        };
        foreach ($rules ?? self::active() as $o) {
            $c = self::config($o);
            if ($o->type === 'free_shipping') {
                $min = (int) round((float) ($c['min'] ?? 0) * 100);
                $z = $c['zone'] ?? 'all';
                if ($min < 100 || ($z !== 'all' && $z !== $zone)) {
                    continue;
                }
                if ($subtotalPaisa >= $min) {
                    $free ??= $o;
                } else {
                    $consider($min, 'free_shipping', 'ফ্রি ডেলিভারি');
                }

                continue;
            }
            if ($o->type !== 'cart_discount' || ($hasCoupon && ! $o->stack_coupon)) {
                continue;
            }
            $max = isset($c['max_discount']) ? (float) $c['max_discount'] : null;
            foreach ($c['tiers'] ?? [] as $t) {
                $min = (int) round((float) ($t['min'] ?? 0) * 100);
                if ($min < 100) {
                    continue;
                }
                if ($subtotalPaisa >= $min) {
                    $d = self::tierPaisa($t, $subtotalPaisa, $max);
                    if ($d > $best) {
                        [$best, $bestOffer] = [$d, $o];
                    }
                } else {
                    $consider($min, 'discount', ($t['kind'] ?? '') === 'percent' ? rtrim(rtrim(number_format((float) $t['value'], 2, '.', ''), '0'), '.').'% ছাড়' : '৳'.rtrim(rtrim(number_format((float) $t['value'], 2, '.', ''), '0'), '.').' ছাড়');
                }
            }
        }

        // Product rules (buy X get Y, bundles): the better of them against the cart steps wins; they do not add up.
        if ($lines !== []) {
            $l = self::evaluateLines($lines, $hasCoupon, $rules);
            if ($l['discount_paisa'] > $best) {
                [$best, $bestOffer] = [min($l['discount_paisa'], $subtotalPaisa), $l['offer']];
            }
        }

        return ['discount_paisa' => $best, 'discount_offer' => $bestOffer, 'free_shipping_offer' => $free, 'next' => $next];
    }

    /**
     * What the product rules take off these cart lines. Lines are product id, unit price (paisa) and quantity.
     * The cheapest units are the ones that get the discount, so a rule never costs the shop more than it promises.
     *
     * @param  list<array{product_id: string, unit: int, qty: int}>  $lines
     * @return array{discount_paisa: int, offer: ?object}
     */
    public static function evaluateLines(array $lines, bool $hasCoupon = false, ?array $rules = null): array
    {
        $units = []; // product id => unit prices (paisa), cheapest first
        foreach ($lines as $l) {
            $pid = strtolower((string) ($l['product_id'] ?? ''));
            for ($i = 0, $n = max(0, min(100, (int) ($l['qty'] ?? 0))); $i < $n; $i++) {
                $units[$pid][] = (int) ($l['unit'] ?? 0);
            }
        }
        foreach ($units as &$u) {
            sort($u);
        }
        unset($u);
        $best = 0;
        $bestOffer = null;
        foreach ($rules ?? self::active() as $o) {
            if (! in_array($o->type, ['buy_x_get_y', 'bundle'], true) || ($hasCoupon && ! $o->stack_coupon)) {
                continue;
            }
            $c = self::config($o);
            $d = 0;
            if ($o->type === 'buy_x_get_y') {
                $buy = strtolower((string) ($c['buy_product_id'] ?? ''));
                $get = strtolower((string) ($c['get_product_id'] ?? ''));
                $bq = max(1, (int) ($c['buy_qty'] ?? 1));
                $gq = max(1, (int) ($c['get_qty'] ?? 1));
                $pct = min(100.0, max(0.0, (float) ($c['percent'] ?? 100)));
                $have = count($units[$buy] ?? []);
                $sets = $buy === $get ? intdiv($have, $bq + $gq) : min(intdiv($have, $bq), intdiv(count($units[$get] ?? []), $gq));
                if ($sets > 0) {
                    // Same product: the dearest units are bought, the cheapest ones are the free ones.
                    $free = array_slice($units[$get], 0, $sets * $gq);
                    $d = (int) floor(array_sum($free) * $pct / 100 / 100) * 100;
                }
            } else {
                $need = [];
                foreach ($c['items'] ?? [] as $row) {
                    $need[strtolower((string) ($row['product_id'] ?? ''))] = max(1, (int) ($row['qty'] ?? 1));
                }
                $price = (int) round((float) ($c['price'] ?? 0) * 100);
                $sets = $need === [] ? 0 : min(array_map(fn ($pid, $q) => intdiv(count($units[$pid] ?? []), $q), array_keys($need), $need));
                if ($sets > 0 && $price > 0) {
                    $regular = 0;
                    foreach ($need as $pid => $q) {
                        $regular += array_sum(array_slice($units[$pid], 0, $sets * $q));
                    }
                    $d = max(0, $regular - $sets * $price);
                }
            }
            if ($d > $best) {
                [$best, $bestOffer] = [$d, $o];
            }
        }

        return ['discount_paisa' => $best, 'offer' => $bestOffer];
    }

    /**
     * The add-on offered for this cart, or null: the first active order_bump whose product is not already in the cart,
     * is on sale, in stock, and whose minimum cart is reached.
     *
     * @param  list<string>  $cartProductIds
     * @return array{offer: object, product: object, price_paisa: int}|null
     */
    public static function bumpFor(array $cartProductIds, int $subtotalPaisa, ?string $onlyOfferId = null): ?array
    {
        $cart = array_map('strtolower', $cartProductIds);
        foreach (self::active() as $o) {
            if ($o->type !== 'order_bump' || ($onlyOfferId !== null && $o->id !== $onlyOfferId)) {
                continue;
            }
            $c = self::config($o);
            $pid = strtolower((string) ($c['product_id'] ?? ''));
            $price = (int) round((float) ($c['price'] ?? 0) * 100);
            if ($pid === '' || $price < 100 || in_array($pid, $cart, true) || $subtotalPaisa < (int) round((float) ($c['min'] ?? 0) * 100)) {
                continue;
            }
            $product = DB::table('products')->where('id', $pid)->where('is_active', 1)->first(['id', 'name_en', 'price', 'cost_price', 'extra_cost']);
            if (! $product) {
                continue;
            }
            $variant = DB::table('product_variants')->where('product_id', $pid)->orderBy('created_at')->first(['stock']);
            if ($variant && (int) $variant->stock < 1) {
                continue;
            }

            return ['offer' => $o, 'product' => $product, 'price_paisa' => $price];
        }

        return null;
    }

    /** Records which offers an order used (once per order and offer). */
    public static function recordUse(string $orderId, ?object $discountOffer, int $discountPaisa, ?object $freeOffer, ?object $bumpOffer = null): void
    {
        foreach (array_filter([[$discountOffer, $discountPaisa, false], [$freeOffer, 0, true], [$bumpOffer, 0, false]], fn ($r) => $r[0]) as [$o, $d, $free]) {
            DB::table('offer_uses')->insertOrIgnore(['id' => (string) \Illuminate\Support\Str::uuid(), 'offer_id' => $o->id, 'order_id' => $orderId,
                'discount' => number_format($d / 100, 2, '.', ''), 'free_shipping' => $free, 'created_at' => now('UTC')->format('Y-m-d H:i:s')]);
        }
    }
}
