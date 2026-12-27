<?php

namespace App\Support\Orders;

use App\Support\Db\Rows;
use App\Support\Rest\Values;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Port of public.place_storefront_order(_request jsonb) (SECURITY DEFINER, read from Supabase Nov 2026).
 * Owns pricing, stock, blocking rules, the order limit and idempotency via checkout_request_id.
 *
 * Returns the same JSON object. Validation failures throw OrderRejected (Postgres RAISE EXCEPTION),
 * and the whole order is rolled back exactly as the Postgres transaction was.
 */
final class PlaceStorefrontOrder
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public static function run(mixed $request): array
    {
        if (! is_array($request) || array_is_list($request) && $request !== []) {
            throw new OrderRejected('Invalid checkout request');
        }
        $requestId = $request['request_id'] ?? null;
        if ($requestId === null) {
            throw new OrderRejected('Checkout request id is required');
        }
        if (! is_string($requestId) || ! preg_match(self::UUID, $requestId)) {
            throw new OrderRejected('Invalid checkout request id');
        }
        $requestId = strtolower($requestId);

        if ($existing = self::existing($requestId)) {
            return self::idempotent($existing, null);
        }

        $phone = preg_replace('/[^0-9]/', '', self::str($request['phone'] ?? ''));
        if (str_starts_with($phone, '0')) {
            $phone = '880'.substr($phone, 1);
        } elseif (! str_starts_with($phone, '880')) {
            $phone = '880'.$phone;
        }

        $name = self::btrim($request['name'] ?? '');
        $address = self::btrim($request['address'] ?? '');
        $notes = self::nullIfEmpty(self::btrim($request['notes'] ?? ''));
        $deviceId = self::nullIfEmpty(self::btrim($request['device_id'] ?? ''));
        $ip = self::nullIfEmpty(self::btrim($request['ip_address'] ?? ''));
        $zone = isset($request['shipping_zone']) ? self::str($request['shipping_zone']) : null;
        $requiresPayment = self::bool($request['requires_advance_payment'] ?? null) ?? false;
        $risk = min(100, max(0, self::int($request['risk_score'] ?? null) ?? 0));
        $flagged = (self::bool($request['is_flagged'] ?? null) ?? false) || $requiresPayment;
        $items = $request['items'] ?? null;
        $fbClickId = self::nullIfEmpty(isset($request['fb_click_id']) ? self::str($request['fb_click_id']) : '');
        $fbp = self::nullIfEmpty(isset($request['fbp']) ? self::str($request['fbp']) : '');
        $fbc = self::nullIfEmpty(isset($request['fbc']) ? self::str($request['fbc']) : '');
        $fbSource = $fbClickId !== null ? 'facebook' : 'organic';
        // The landing page the order was placed on (only a real, existing page counts).
        $landingSlug = isset($request['landing_slug']) && is_string($request['landing_slug']) && preg_match('/^[a-z0-9][a-z0-9-]{0,118}$/', $request['landing_slug'])
            && DB::table('landing_pages')->where('slug', $request['landing_slug'])->exists() ? $request['landing_slug'] : null;

        $len = fn (string $s) => mb_strlen($s);
        if ($name === '' || $len($name) < 2 || $len($name) > 200) {
            throw new OrderRejected('Invalid customer name');
        }
        if (! preg_match('/^8801[3-9][0-9]{8}$/', $phone)) {
            throw new OrderRejected('Invalid phone number');
        }
        if ($len($address) < 10 || $len($address) > 1000) {
            throw new OrderRejected('Invalid delivery address');
        }
        if (! in_array($zone, ['inside_dhaka', 'outside_dhaka'], true)) {
            throw new OrderRejected('Invalid delivery area');
        }
        if (! is_array($items) || ! array_is_list($items) || count($items) < 1 || count($items) > 100) {
            throw new OrderRejected('Cart must contain between 1 and 100 items');
        }

        // pg_advisory_xact_lock(hashtext('checkout:'||phone)) and the device lock: one checkout at a time
        // per phone and per device, so the order limit cannot be raced.
        $locks = ['zc:'.md5('checkout:'.$phone)];
        if ($deviceId !== null) {
            $locks[] = 'zc:'.md5('checkout-device:'.$deviceId);
        }
        foreach ($locks as $i => $lock) {
            if ((int) DB::scalar('SELECT GET_LOCK(?, 30)', [$lock]) !== 1) {
                self::release(array_slice($locks, 0, $i));
                throw new OrderRejected('Checkout is busy, please try again');
            }
        }

        try {
            $values = compact('requestId', 'phone', 'name', 'address', 'notes', 'deviceId', 'ip', 'zone', 'requiresPayment',
                'risk', 'flagged', 'items', 'fbClickId', 'fbp', 'fbc', 'fbSource', 'landingSlug');

            return DB::transaction(fn () => self::place($values, $request));
        } catch (QueryException $e) {
            // unique_violation on checkout_request_id: a parallel retry of the same checkout won.
            if (($e->errorInfo[1] ?? null) === 1062 && ($existing = self::existing($requestId))) {
                return self::idempotent($existing, $phone);
            }
            throw $e;
        } finally {
            self::release($locks);
        }
    }

    private static function place(array $v, array $request): array
    {
        // Only a blocked phone number stops an order. A blocked device or IP only marks the order as suspicious:
        // mobile operators share one IPv4 among thousands of customers (CGNAT), so an IP block stopped real buyers.
        $blocked = DB::table('blocked_entries')->where('type', 'phone')->where('value', $v['phone'])->exists()
            || DB::table('customers')->where('phone', $v['phone'])->where('is_blocked', 1)->exists();
        if ($blocked) {
            return ['success' => false, 'error_code' => 'CUSTOMER_BLOCKED', 'message' => 'This customer is blocked.'];
        }
        $suspect = DB::table('blocked_entries')
            ->where(function ($q) use ($v) {
                $q->whereRaw('1 = 0');
                if ($v['deviceId'] !== null) {
                    $q->orWhere(fn ($q) => $q->where('type', 'device')->where('value', $v['deviceId']));
                }
                if ($v['ip'] !== null) {
                    $q->orWhere(fn ($q) => $q->where('type', 'ip')->where('value', $v['ip']));
                }
            })->pluck('type')->unique()->values()->all();
        if ($suspect !== []) {
            $v['flagged'] = true;
            $v['risk'] = max($v['risk'], 80);
            $v['suspectNote'] = 'সন্দেহজনক: ব্লক তালিকার '.implode(' ও ', array_map(fn ($t) => $t === 'ip' ? 'IP' : 'ডিভাইস', $suspect)).' থেকে অর্ডার';
        }

        $limit = self::setting('order_limit_config');
        $enabled = self::bool($limit['is_enabled'] ?? null) ?? true;
        $windowHours = max(1, self::int($limit['time_window_hours'] ?? null) ?? 24);
        $maxOrders = max(1, self::int($limit['max_orders'] ?? null) ?? 1);
        $cutoff = now('UTC')->subHours($windowHours);

        if ($enabled) {
            $recent = DB::table('orders')
                ->where('is_deleted', 0)
                ->whereNotIn('status', ['cancelled', 'abandoned'])
                ->where('created_at', '>=', $cutoff->format('Y-m-d H:i:s.u'))
                ->where(function ($q) use ($v) {
                    $q->where('customer_phone', $v['phone']);
                    if ($v['deviceId'] !== null) {
                        $q->orWhere('device_id', $v['deviceId']);
                    }
                })
                ->selectRaw('count(*) as n, min(created_at) as oldest')->first();
            if ((int) $recent->n >= $maxOrders) {
                $oldest = $recent->oldest ? \Illuminate\Support\Carbon::parse($recent->oldest, 'UTC') : now('UTC');
                $retryAt = $oldest->copy()->addHours($windowHours);
                Rows::insert('order_limit_notifications', [
                    'phone' => $v['phone'], 'device_id' => $v['deviceId'], 'ip_address' => $v['ip'],
                    'notified_at' => $retryAt->format('Y-m-d H:i:s.u'), 'is_sent' => false,
                ]);

                return [
                    'success' => false, 'error_code' => 'ORDER_COOLDOWN',
                    'message' => 'Order limit reached.', 'time_window_hours' => $windowHours,
                    'max_orders' => $maxOrders, 'earliest_retry_at' => Values::isoTimestamp($retryAt->format('Y-m-d H:i:s.u')),
                ];
            }
        }

        $customerId = DB::table('customers')->where('phone', $v['phone'])->orderBy('created_at')->lockForUpdate()->value('id');
        if ($customerId === null) {
            $customerId = Rows::insert('customers', [
                'name' => $v['name'], 'phone' => $v['phone'], 'address' => $v['address'], 'ip_address' => $v['ip'], 'total_orders' => 1,
            ])['id'];
        } else {
            $changes = ['name' => $v['name'], 'address' => $v['address']];
            if ($v['ip'] !== null) {
                $changes['ip_address'] = $v['ip'];
            }
            Rows::update('customers', ['id' => $customerId], $changes);
        }

        // Money in paisa (integers) so totals are exact, like Postgres numeric.
        $subtotal = 0;
        $lines = []; // what each cart line costs per unit, for the product rules (buy X get Y, bundles)
        foreach ($v['items'] as $item) {
            $qty = self::int(is_array($item) ? ($item['quantity'] ?? null) : null);
            if ($qty === null) {
                throw new OrderRejected('Invalid item quantity');
            }
            if ($qty < 1 || $qty > 100) {
                throw new OrderRejected('Invalid item quantity');
            }
            $product = self::product($item, true);
            if (! $product) {
                throw new OrderRejected('A cart product is unavailable');
            }
            $pick = VariantPricing::find($product->id, self::btrim($item['size'] ?? ''), self::nullIfEmpty(self::btrim($item['color'] ?? '')));
            $unitPaisa = VariantPricing::unitPaisa($product, $pick, $qty);
            $subtotal += $unitPaisa * $qty;
            $lines[] = ['product_id' => (string) $product->id, 'unit' => $unitPaisa, 'qty' => $qty];
        }

        // Order bump: an add-on the customer ticked at checkout, priced here from the offer (never from the browser).
        $bump = null;
        if (is_string($request['bump_offer_id'] ?? null) && preg_match(self::UUID, $request['bump_offer_id'])) {
            $bump = Offers::bumpFor(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $v['items']), $subtotal, strtolower($request['bump_offer_id']));
            if ($bump) {
                $subtotal += $bump['price_paisa'];
            }
        }

        $shipping = self::paisa(Shipping::rate($v['zone']));
        // Free delivery: only while it is switched on and EVERY product in the cart is marked free shipping.
        $allFree = Shipping::allFree(array_map(fn ($item) => self::uuidOrNull($item['product_id'] ?? null), $v['items']));
        if ($allFree) {
            $shipping = 0;
        }
        // Coupon from the ad link: checked again here and counted inside this transaction.
        $discount = 0;
        $couponCode = null;
        $notes = [];
        if (is_string($request['coupon_code'] ?? null) && $request['coupon_code'] !== '') {
            $q = Coupons::quote($request['coupon_code'], $subtotal, true, $v['phone']);
            if ($q['ok']) {
                $discount = $q['discount_paisa'];
                $couponCode = $q['coupon']->code;
                $notes[] = 'Coupon '.$couponCode;
                DB::table('coupons')->where('id', $q['coupon']->id)->update(['used_count' => DB::raw('used_count + 1'), 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
            }
        }
        // Offer rules (Marketing → Offers): a cart discount and / or free delivery, decided here, never by the browser.
        $offer = Offers::evaluate($subtotal, $v['zone'], $discount > 0, null, $lines);
        $offerDiscount = min($offer['discount_paisa'], max(0, $subtotal - $discount));
        if ($offerDiscount > 0) {
            $discount += $offerDiscount;
            $notes[] = 'Offer '.$offer['discount_offer']->name;
        }
        $freeOffer = $offer['free_shipping_offer'] && $shipping > 0 ? $offer['free_shipping_offer'] : null;
        if ($freeOffer) {
            $shipping = 0;
            $notes[] = 'Free delivery '.$freeOffer->name;
        }
        $couponNote = $notes === [] ? null : mb_substr(implode(' + ', $notes), 0, 250);
        $total = $subtotal + $shipping - $discount;
        $advance = $v['requiresPayment']
            ? min($total, max(0, self::paisa($request['advance_payment_amount'] ?? 0)))
            : 0;

        $order = Rows::insert('orders', [
            'customer_id' => $customerId, 'shipping_zone' => $v['zone'], 'shipping_cost' => self::money($shipping),
            'subtotal' => self::money($subtotal), 'total' => self::money($total),
            'discount_amount' => $discount > 0 ? self::money($discount) : null, 'discount_note' => $couponNote,
            'customer_name' => $v['name'], 'customer_phone' => $v['phone'], 'customer_address' => $v['address'], 'notes' => $v['notes'],
            'requires_advance_payment' => $v['requiresPayment'], 'advance_payment_amount' => self::money($advance),
            'advance_payment_status' => $v['requiresPayment'] ? 'pending' : 'not_required',
            'risk_score' => $v['risk'], 'is_flagged' => $v['flagged'], 'device_id' => $v['deviceId'], 'ip_address' => $v['ip'],
            'fb_click_id' => $v['fbClickId'], 'fbp' => $v['fbp'], 'fbc' => $v['fbc'], 'fb_source' => $v['fbSource'], 'landing_slug' => $v['landingSlug'],
            'checkout_request_id' => $v['requestId'],
        ] + OrderSource::fromVisit($request['source'] ?? null, $v['fbClickId']) + [
            'admin_notes' => $v['suspectNote'] ?? null,
        ]);

        if ($couponCode !== null) {
            Coupons::recordUse((string) $q['coupon']->id, $order['id'], $v['phone']);
        }
        Offers::recordUse($order['id'], $offerDiscount > 0 ? $offer['discount_offer'] : null, $offerDiscount, $freeOffer, $bump['offer'] ?? null);

        foreach ($v['items'] as $item) {
            $qty = self::int($item['quantity']);
            $color = self::nullIfEmpty(self::btrim($item['color'] ?? ''));
            $size = self::btrim($item['size'] ?? '');
            $product = self::product($item, false);

            $variant = VariantPricing::find($product->id, $size, $color, true);
            if (! $variant && $color === null) {
                // A product sold without a colour pick: take from its first variant (as before).
                $variant = DB::table('product_variants')->where('product_id', $product->id)
                    ->orderBy('created_at')->limit(1)->lockForUpdate()->first(['id', 'stock', 'price']);
            }
            if ($variant) {
                if ((int) $variant->stock < $qty) {
                    throw new OrderRejected('Insufficient stock for '.$product->name_en);
                }
                Rows::update('product_variants', ['id' => $variant->id], ['stock' => (int) $variant->stock - $qty]);
            }

            $unit = VariantPricing::unitPaisa($product, $variant, $qty);
            Rows::insert('order_items', [
                'order_id' => $order['id'], 'product_id' => $product->id, 'product_name' => $product->name_en,
                'product_price' => self::money($unit), 'cost_price' => $product->cost_price, 'extra_cost' => $product->extra_cost,
                'size' => $size, 'color' => $color, 'quantity' => $qty,
                'total' => self::money($unit * $qty),
            ]);
        }

        if ($bump) {
            $bp = $bump['product'];
            $bv = DB::table('product_variants')->where('product_id', $bp->id)->orderBy('created_at')->limit(1)->lockForUpdate()->first(['id', 'stock']);
            if ($bv) {
                if ((int) $bv->stock < 1) {
                    throw new OrderRejected('The add-on item just went out of stock. Untick it and place the order again.');
                }
                Rows::update('product_variants', ['id' => $bv->id], ['stock' => (int) $bv->stock - 1]);
            }
            Rows::insert('order_items', [
                'order_id' => $order['id'], 'product_id' => $bp->id, 'product_name' => $bp->name_en,
                'product_price' => self::money($bump['price_paisa']), 'cost_price' => $bp->cost_price, 'extra_cost' => $bp->extra_cost,
                'size' => '', 'color' => null, 'quantity' => 1, 'total' => self::money($bump['price_paisa']),
            ]);
        }

        return [
            'success' => true, 'idempotent' => false,
            'orderId' => $order['id'], 'orderNumber' => $order['order_number'],
            'customerId' => $customerId, 'formattedPhone' => $v['phone'],
            'subtotal' => self::num($subtotal), 'shippingCost' => self::num($shipping), 'total' => self::num($total),
            'discount' => self::num($discount), 'couponCode' => $couponCode,
        ];
    }

    // --- helpers ------------------------------------------------------------------------------

    private static function existing(string $requestId): ?object
    {
        return DB::table('orders')->where('checkout_request_id', $requestId)
            ->first(['id', 'order_number', 'customer_id', 'subtotal', 'shipping_cost', 'total']);
    }

    private static function idempotent(object $o, ?string $phone): array
    {
        return [
            'success' => true, 'idempotent' => true,
            'orderId' => $o->id, 'orderNumber' => $o->order_number,
            'customerId' => $o->customer_id, 'formattedPhone' => $phone,
            'subtotal' => Values::number((string) $o->subtotal), 'shippingCost' => Values::number((string) $o->shipping_cost),
            'total' => Values::number((string) $o->total),
        ];
    }

    private static function product(mixed $item, bool $share): ?object
    {
        $id = is_array($item) ? ($item['product_id'] ?? null) : null;
        if (! is_string($id) || ! preg_match(self::UUID, $id)) {
            // (v_item->>'product_id')::uuid fails the same way in Postgres
            throw new OrderRejected('invalid input syntax for type uuid: "'.(is_scalar($id) ? $id : '').'"');
        }
        $q = DB::table('products')->where('id', strtolower($id))->where('is_active', 1);
        if ($share) {
            $q->sharedLock();
        }

        return $q->first(['id', 'name_en', 'price', 'cost_price', 'extra_cost', 'quantity_tiers']);
    }

    private static function setting(string $key, mixed $missing = []): mixed
    {
        $row = DB::table('site_settings')->where('key', $key)->first(['value']);
        if (! $row) {
            return $missing;
        }
        $value = json_decode((string) $row->value, true);

        return is_array($value) ? $value : [];
    }

    private static function release(array $locks): void
    {
        foreach ($locks as $lock) {
            DB::scalar('SELECT RELEASE_LOCK(?)', [$lock]);
        }
    }

    private static function uuidOrNull(mixed $v): ?string
    {
        return is_string($v) && preg_match(self::UUID, $v) ? strtolower($v) : null;
    }

    /** ->> on a JSON value: strings as-is, numbers/bools as their JSON text. */
    private static function str(mixed $v): string
    {
        return match (true) {
            is_string($v) => $v,
            is_bool($v) => $v ? 'true' : 'false',
            is_int($v), is_float($v) => json_encode($v),
            $v === null => '',
            default => json_encode($v, JSON_UNESCAPED_UNICODE),
        };
    }

    /** Postgres btrim(): spaces only. */
    private static function btrim(mixed $v): string
    {
        return trim(self::str($v), ' ');
    }

    private static function nullIfEmpty(string $s): ?string
    {
        return $s === '' ? null : $s;
    }

    /** (x->>'k')::boolean */
    private static function bool(mixed $v): ?bool
    {
        if ($v === null) {
            return null;
        }
        $s = strtolower(trim(self::str($v)));

        return match ($s) {
            'true', 't', 'yes', 'y', 'on', '1' => true,
            'false', 'f', 'no', 'n', 'off', '0' => false,
            default => throw new OrderRejected('invalid input syntax for type boolean: "'.$s.'"'),
        };
    }

    /** (x->>'k')::integer — null for JSON null, error for non-integers. */
    private static function int(mixed $v): ?int
    {
        if ($v === null) {
            return null;
        }
        $s = trim(self::str($v));
        if (! preg_match('/^[+-]?\d+$/', $s)) {
            throw new OrderRejected('invalid input syntax for type integer: "'.$s.'"');
        }

        return (int) $s;
    }

    /** numeric → paisa (exact for values with ≤ 2 decimals, as all prices are). */
    private static function paisa(mixed $v): int
    {
        $s = trim(self::str($v));
        if (! is_numeric($s)) {
            throw new OrderRejected('invalid input syntax for type numeric: "'.$s.'"');
        }

        return (int) round(((float) $s) * 100);
    }

    private static function money(int $paisa): string
    {
        return number_format($paisa / 100, 2, '.', '');
    }

    private static function num(int $paisa): int|float
    {
        return $paisa % 100 === 0 ? intdiv($paisa, 100) : $paisa / 100;
    }
}
