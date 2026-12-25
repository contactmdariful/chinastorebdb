<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Orders\OrderEffects;
use App\Support\Rest\Values;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/abandoned-checkout (index.ts + capture.ts + captureSchema.ts).
 *  - capture : save/refresh this checkout session's draft and its "Incomplete" mirror order
 *  - convert : mark the draft converted once its real order is verified
 *  - cleanup : staff archive incomplete orders of a phone (public callers: a no-op)
 *  - expire  : expire pending drafts past expires_at
 * The old "save" action is not ported: nothing calls it since the session-draft capture replaced it
 * (it answers "Unknown action" like any other unsupported action).
 */
final class AbandonedCheckout extends EdgeFunction
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public function handle(Request $request, string $subpath): Response
    {
        try {
            $body = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($body)) {
                throw new \RuntimeException("Cannot destructure property 'action' of 'body' as it is null.");
            }
            $action = array_is_list($body) && $body !== [] ? null : ($body['action'] ?? null);

            return match ($action) {
                'capture', 'convert' => $this->capture($body, $request),
                'cleanup' => $this->cleanup($body, $request),
                'expire' => $this->expire(),
                default => $this->json(['success' => false, 'message' => 'Unknown action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('ABANDONED_CHECKOUT_E02', ['error' => $e->getMessage()]);

            return $this->json(['success' => false, 'message' => $e->getMessage() ?: 'Unknown error'], 500);
        }
    }

    // --- capture / convert (capture.ts) ---------------------------------------------------------

    private function capture(array $body, Request $request, int $attempt = 0): Response
    {
        try {
            if (($body['action'] ?? null) === 'convert') {
                return $this->convert($body);
            }
            $input = self::captureInput($body);
            if ($input === null) {
                return $this->json(['success' => false, 'code' => 'DRAFT_INVALID_INPUT'], 400);
            }

            $draftCols = ['id', 'status', 'recovered', 'device_id', 'customer_phone', 'created_at', 'converted_order_id'];
            $draft = DB::table('abandoned_checkouts')->where('id', $input['draft_id'])->first($draftCols);
            if ($draft && (! self::canEditDraft($draft, $input['device_id']) || $draft->customer_phone !== $input['phone'])) {
                return $this->json(['success' => true, 'skipped' => true, 'code' => 'DRAFT_PROTECTED']);
            }

            // Keep the successful-order race guard, not the unrelated order-placement cooldown.
            $recentOrder = DB::table('orders')->where('customer_phone', $input['phone'])->where('device_id', $input['device_id'])
                ->where('is_deleted', 0)->where('status', '!=', 'abandoned')->where('status', '!=', 'cancelled')
                ->where('created_at', '>=', now('UTC')->subMinutes(30)->format('Y-m-d H:i:s.u'))->exists();
            if ($recentOrder) {
                return $this->json(['success' => true, 'skipped' => true, 'code' => 'DRAFT_ORDER_EXISTS']);
            }

            $productIds = array_values(array_unique(array_column($input['cart_data'], 'productId')));
            $products = DB::table('products')->whereIn('id', $productIds)->get(['id', 'free_shipping']);
            if ($products->count() !== count($productIds)) {
                return $this->json(['success' => false, 'code' => 'DRAFT_INVALID_PRODUCTS'], 400);
            }
            $shippingCost = \App\Support\Orders\Shipping::allFree($productIds) ? 0
                : self::number(\App\Support\Orders\Shipping::rate($input['shipping_zone']));
            $subtotal = array_reduce($input['cart_data'], fn ($sum, $i) => $sum + $i['price'] * $i['quantity'], 0);
            $total = $subtotal + $shippingCost;
            $values = ['customer_name' => $input['name'], 'customer_address' => $input['address'],
                'shipping_zone' => $input['shipping_zone'], 'cart_items' => $input['cart_data'], 'subtotal' => $subtotal, 'total' => $total];

            if (! $draft) {
                try {
                    Rows::insert('abandoned_checkouts', ['id' => $input['draft_id'], 'customer_phone' => $input['phone'],
                        'device_id' => $input['device_id'], 'status' => 'pending'] + $values);
                } catch (QueryException $e) {
                    if (($e->errorInfo[1] ?? null) === 1062 && $attempt < 3) {
                        // An overlapping keepalive may have won insertion. Retry only this capability.
                        return $this->capture($body, $request, $attempt + 1);
                    }
                    throw $e;
                }
                $draft = DB::table('abandoned_checkouts')->where('id', $input['draft_id'])->first($draftCols);
            } else {
                $updated = Rows::update('abandoned_checkouts', fn ($q) => $q->where('id', $input['draft_id'])
                    ->where('device_id', $input['device_id'])->where('status', 'pending')->where('recovered', 0), $values);
                if ($updated === []) {
                    return $this->json(['success' => true, 'skipped' => true, 'code' => 'DRAFT_PROTECTED']);
                }
            }
            if (! $draft) {
                throw new \RuntimeException('DRAFT_DATABASE_ERROR');
            }

            // Read cached ratings only; capture itself never requests a courier check.
            $cached = DB::table('fraud_check_cache')->where('phone', $input['phone'])
                ->where('expires_at', '>', now('UTC')->format('Y-m-d H:i:s.u'))->first(['rating', 'source']);
            if (! $cached) {
                // No rating yet: fetch it once in the background (after the answer), so the incomplete order shows it.
                \App\Support\Background::run('COURIER_RATING_WARMUP_E02', fn () => \App\Support\Courier\RatingWarmup::warm($input['phone']));
            }
            $rating = $cached && $cached->rating !== null ? Values::number((string) $cached->rating) : 50;
            $source = $cached->source ?? 'new_customer';
            $orderValues = ['customer_name' => $input['name'], 'customer_address' => $input['address'],
                'shipping_zone' => $input['shipping_zone'], 'shipping_cost' => $shippingCost, 'subtotal' => $subtotal, 'total' => $total,
                'notes' => json_encode(['cart_data' => $input['cart_data'], 'source' => 'abandoned_checkout', 'rating' => $rating, 'rating_source' => $source],
                    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'device_id' => $input['device_id'], 'risk_score' => (int) round(max(0, 100 - $rating)),
            ] + self::landingSlug($body['landing_slug'] ?? null) + self::draftVisitor($input['meta_context'], $request->userAgent(), $this->clientIp($request));

            if ($draft->converted_order_id) {
                // Only update an incomplete mirror created for this session, never historical orders.
                Rows::update('orders', fn ($q) => $q->where('id', $draft->converted_order_id)->where('status', 'abandoned')
                    ->where('is_deleted', 0)->where('device_id', $input['device_id'])->where('created_at', '>=', $draft->created_at), $orderValues);
            } else {
                $existing = DB::table('orders')->where('customer_phone', $input['phone'])->where('status', 'abandoned')->where('is_deleted', 0)
                    ->first(['id', 'customer_name', 'customer_address', 'call_status', 'follow_up_at']);
                // A returning visitor's incomplete order that nobody has touched (same name/address as the draft it was
                // made from, no call started) follows the new cart. A staff-edited one is never overwritten or relinked.
                if ($existing && $this->untouchedMirror($existing)) {
                    Rows::update('orders', fn ($q) => $q->where('id', $existing->id)->where('status', 'abandoned')->where('is_deleted', 0), $orderValues + ['created_at' => $draft->created_at]); // the new session's start, so its later edits keep following
                    Rows::update('abandoned_checkouts', fn ($q) => $q->where('id', $input['draft_id'])->where('status', 'pending')
                        ->where('recovered', 0)->where('device_id', $input['device_id']), ['converted_order_id' => $existing->id]);
                }
                if (! $existing) {
                    $customerId = DB::table('customers')->where('phone', $input['phone'])->orderBy('created_at')->value('id')
                        ?? Rows::insert('customers', ['name' => $input['name'], 'phone' => $input['phone'], 'address' => $input['address']])['id'];
                    $mirror = null;
                    try {
                        $mirror = Rows::insert('orders', $orderValues + ['customer_id' => $customerId, 'customer_phone' => $input['phone'],
                            'status' => 'abandoned', 'order_number' => null]);
                    } catch (QueryException $e) {
                        if (($e->errorInfo[1] ?? null) !== 1062) {
                            throw $e;
                        }
                    }
                    if ($mirror) {
                        Rows::update('abandoned_checkouts', fn ($q) => $q->where('id', $input['draft_id'])->where('status', 'pending')
                            ->where('recovered', 0)->where('device_id', $input['device_id']), ['converted_order_id' => $mirror['id']]);
                    }
                }
            }
            Rows::update('abandoned_checkouts', fn ($q) => $q->where('id', $input['draft_id'])->where('device_id', $input['device_id'])
                ->where('status', 'pending')->where('recovered', 0), ['rating' => $rating, 'rating_source' => $source]);

            return $this->json(['success' => true, 'saved' => true, 'draft_id' => $input['draft_id']]);
        } catch (\Throwable $e) {
            Log::error('ABANDONED_CHECKOUT_CAPTURE_ERROR', ['error' => $e->getMessage()]);

            return $this->json(['success' => false, 'code' => 'DRAFT_DATABASE_ERROR'], 500);
        }
    }

    private function convert(array $body): Response
    {
        $ok = self::uuid($body['draft_id'] ?? null) && self::uuid($body['order_id'] ?? null)
            && is_string($body['device_id'] ?? null) && self::len($body['device_id']) >= 1 && self::len($body['device_id']) <= 255;
        if (! $ok) {
            return $this->json(['success' => false, 'code' => 'DRAFT_INVALID_INPUT'], 400);
        }
        $draftId = strtolower($body['draft_id']);
        $device = $body['device_id'];
        $draft = DB::table('abandoned_checkouts')->where('id', $draftId)->where('device_id', $device)->first(['id', 'status', 'customer_phone']);
        if (! $draft) {
            return $this->json(['success' => true, 'skipped' => true]);
        }
        $order = DB::table('orders')->where('id', strtolower($body['order_id']))->where('customer_phone', $draft->customer_phone)
            ->where('device_id', $device)->where('status', '!=', 'abandoned')->where('is_deleted', 0)->first(['id', 'created_at']);
        if (! $order) {
            return $this->json(['success' => false, 'code' => 'DRAFT_ORDER_NOT_VERIFIED'], 403);
        }
        // The real-order trigger can already have converted this NEW session draft.
        // Never accept a capability for an old/staff-recovered draft.
        $tooOld = \Illuminate\Support\Carbon::parse($order->created_at, 'UTC')->addMinutes(30)->isPast();
        if ($tooOld || ! in_array($draft->status, ['pending', 'converted'], true)) {
            return $this->json(['success' => true, 'skipped' => true]);
        }
        Rows::update('abandoned_checkouts', fn ($q) => $q->where('id', $draftId)->where('device_id', $device)->whereIn('status', ['pending', 'converted']),
            ['status' => 'converted', 'converted_order_id' => $order->id]);

        return $this->json(['success' => true, 'converted' => true]);
    }

    /** captureSchema (zod): the validated, normalised input, or null. Unknown keys are dropped. */
    public static function captureInput(array $b): ?array
    {
        if (! self::uuid($b['draft_id'] ?? null) || ! is_string($b['phone'] ?? null)) {
            return null;
        }
        $digits = preg_replace('/\D/', '', strtr($b['phone'], ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']));
        if (! preg_match('/^(?:0|880)?1[3-9]\d{8}$/', $digits)) {
            return null;
        }
        $phone = str_starts_with($digits, '880') ? $digits : '880'.preg_replace('/^0/', '', $digits);

        $str = function (string $k, int $max) use ($b): ?string {
            if (! array_key_exists($k, $b)) {
                return '';
            }
            if (! is_string($b[$k])) {
                return null;
            }
            $t = self::jsTrim($b[$k]);

            return self::len($t) <= $max ? $t : null;
        };
        $name = $str('name', 255);
        $address = $str('address', 2000);
        $device = $b['device_id'] ?? null;
        $zone = $b['shipping_zone'] ?? null;
        if ($name === null || $address === null || ! is_string($device) || self::len($device) < 1 || self::len($device) > 255
            || ! in_array($zone, ['inside_dhaka', 'outside_dhaka'], true)) {
            return null;
        }

        $cart = $b['cart_data'] ?? null;
        if (! is_array($cart) || ! array_is_list($cart) || count($cart) < 1 || count($cart) > 20) {
            return null;
        }
        $items = [];
        foreach ($cart as $i) {
            if (! is_array($i) || (array_is_list($i) && $i !== [])) {
                return null;
            }
            $price = $i['price'] ?? null;
            $qty = $i['quantity'] ?? null;
            $ok = self::uuid($i['productId'] ?? null)
                && is_string($i['productName'] ?? null) && self::len($i['productName']) <= 500
                && (is_int($price) || is_float($price)) && is_finite($price) && $price >= 0
                && (is_int($qty) || (is_float($qty) && floor($qty) === $qty)) && $qty >= 1 && $qty <= 100
                && (! array_key_exists('size', $i) || (is_string($i['size']) && self::len($i['size']) <= 100))
                && (! array_key_exists('color', $i) || $i['color'] === null || (is_string($i['color']) && self::len($i['color']) <= 100));
            if (! $ok) {
                return null;
            }
            $item = ['productId' => $i['productId'], 'productName' => $i['productName'], 'price' => $price, 'quantity' => $qty];
            foreach (['size', 'color'] as $k) {
                if (array_key_exists($k, $i)) {
                    $item[$k] = $i[$k];
                }
            }
            $items[] = $item;
        }

        $meta = $b['meta_context'] ?? null;
        if ($meta !== null && (! is_array($meta) || (array_is_list($meta) && $meta !== []))) {
            return null;
        }

        return ['draft_id' => strtolower($b['draft_id']), 'phone' => $phone, 'name' => $name, 'address' => $address,
            'device_id' => $device, 'shipping_zone' => $zone, 'cart_data' => $items, 'meta_context' => $meta];
    }

    /**
     * draftVisitor(): consented ad-click identifiers for the incomplete-order mirror, so a Purchase sent
     * after staff recover the lead still carries the visitor's click. Keys without a valid value are left out.
     */
    public static function draftVisitor(mixed $context, ?string $userAgent, ?string $ip): array
    {
        $ctx = OrderEffects::record($context);
        if ($ctx === []) {
            return [];
        }
        $out = [];
        if ($fbp = OrderEffects::browserId($ctx['fbp'] ?? null)) {
            $out['fbp'] = $fbp;
        }
        if ($fbc = OrderEffects::browserId($ctx['fbc'] ?? null)) {
            $out['fbc'] = $fbc;
        }
        $click = OrderEffects::text($ctx['fbclid'] ?? null, 500);
        if ($click !== null && preg_match('/^[A-Za-z0-9_-]+$/', $click)) {
            $out['fb_click_id'] = $click;
            $out['fb_source'] = 'facebook';
        }
        $out += OrderEffects::checkoutSnapshot(['meta_context' => $ctx], $userAgent);
        if ($ip !== null && $ip !== '' && strlen($ip) <= 100) {
            $out['ip_address'] = $ip;
        }

        return $out;
    }

    /** Only a safe slug (/lp/<slug>) is kept; anything else is dropped. */
    private static function landingSlug(mixed $v): array
    {
        return is_string($v) && preg_match('/^[a-z0-9][a-z0-9-]{0,118}$/', $v) && DB::table('landing_pages')->where('slug', $v)->exists()
            ? ['landing_slug' => $v] : [];
    }

    /** True while the incomplete order still equals the draft it was created from and no call was started on it. */
    private function untouchedMirror(object $order): bool
    {
        if ($order->follow_up_at !== null || ! in_array($order->call_status, [null, '', 'none'], true)) {
            return false;
        }
        $draft = DB::table('abandoned_checkouts')->where('converted_order_id', $order->id)->orderByDesc('updated_at')->first(['customer_name', 'customer_address']);

        return $draft !== null && (string) $draft->customer_name === (string) $order->customer_name
            && (string) $draft->customer_address === (string) $order->customer_address;
    }

    private static function canEditDraft(object $row, string $device): bool
    {
        return $row->status === 'pending' && ! (int) $row->recovered && $row->device_id === $device;
    }

    // --- cleanup / expire ----------------------------------------------------------------------

    private function cleanup(array $body, Request $request): Response
    {
        $phone = $body['phone'] ?? null;
        if (! $phone) {
            return $this->json(['success' => false, 'message' => 'Phone required'], 400);
        }
        $digits = preg_replace('/\D/', '', is_string($phone) ? $phone : json_encode($phone));
        $normalized = str_starts_with($digits, '880') ? $digits : (str_starts_with($digits, '0') ? '880'.substr($digits, 1) : '880'.$digits);

        // Only authenticated staff may archive incomplete orders. Public checkout
        // cleanup is intentionally a no-op: a phone number is not authorization.
        $user = $request->user();
        if (! $user || $user->access()->roles === []) {
            return $this->json(['success' => true, 'archived' => 0]);
        }
        $archived = DB::transaction(fn () => Rows::update('orders', fn ($q) => $q->where('customer_phone', $normalized)
            ->where('status', 'abandoned')->where('payment_status', 'pending')->where('is_deleted', 0),
            ['is_deleted' => true, 'deleted_at' => now('UTC')->format('Y-m-d H:i:s.u')]));
        foreach ($archived as $order) {
            Rows::insert('activity_logs', ['user_id' => $user->id, 'action' => 'archive_incomplete_order',
                'entity_type' => 'order', 'entity_id' => $order['id'],
                'details' => ['order_number' => $order['order_number'], 'source' => 'reset_limit']]);
        }

        return $this->json(['success' => true]);
    }

    private function expire(): Response
    {
        $expired = Rows::update('abandoned_checkouts', fn ($q) => $q->where('status', 'pending')
            ->where('expires_at', '<', now('UTC')->format('Y-m-d H:i:s.u')), ['status' => 'expired']);

        return $this->json(['success' => true, 'expired' => count($expired)]);
    }

    // --- helpers ---------------------------------------------------------------------------------

    private static function uuid(mixed $v): bool
    {
        return is_string($v) && preg_match(self::UUID, $v) === 1;
    }

    private static function len(string $s): int
    {
        return intdiv(strlen((string) mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }

    private static function jsTrim(string $s): string
    {
        return preg_replace('/^[\s\x{FEFF}\x{A0}]+|[\s\x{FEFF}\x{A0}]+$/u', '', $s) ?? trim($s);
    }

    /** Number(x) for a stored shipping rate. */
    private static function number(mixed $v): int|float
    {
        if (is_int($v) || is_float($v)) {
            return $v;
        }
        if (is_bool($v)) {
            return (int) $v;
        }
        $t = is_string($v) ? self::jsTrim($v) : '';

        return $t === '' ? 0 : (is_numeric($t) ? $t + 0 : NAN);
    }
}
