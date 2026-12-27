<?php

namespace App\Functions;

use App\Support\Orders\OrderEffects;
use App\Support\Orders\OrderRejected;
use App\Support\Orders\PlaceStorefrontOrder;
use App\Support\Background;
use App\Support\Meta\InstantPurchase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/place-order/index.ts. Validates the checkout body (same rules and
 * messages), runs place_storefront_order, then starts the after-order work (customer/admin
 * notification, courier rating, Meta OrderPlaced) without delaying the response.
 */
final class PlaceOrder extends EdgeFunction
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public function cors(): array
    {
        // Let browsers remember the permission check, so each order skips one round trip.
        return parent::CORS + ['Access-Control-Max-Age' => '7200'];
    }

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['success' => false, 'message' => 'Method not allowed'], 405);
        }
        try {
            $payload = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->json(['success' => false, 'message' => 'Invalid checkout information'], 400);
        }

        [$data, $errors] = self::validate($payload);
        if ($errors) {
            return $this->json(['success' => false, 'message' => 'Invalid checkout information', 'details' => $errors], 400);
        }

        $context = OrderEffects::record(OrderEffects::record($payload)['meta_context'] ?? null);
        $ids = [
            'fbp' => $data['fbp'] ?: (OrderEffects::browserId($context['fbp'] ?? null) ?: null),
            'fbc' => $data['fbc'] ?: (OrderEffects::browserId($context['fbc'] ?? null) ?: null),
            'fb_click_id' => $data['fb_click_id'] ?: (OrderEffects::text($context['fbclid'] ?? null, 500) ?: null),
        ];

        try {
            $result = PlaceStorefrontOrder::run(array_merge($data, $ids, ['ip_address' => $this->clientIp($request)]));
        } catch (OrderRejected $e) {
            Log::error('PLACE_ORDER_E01');
            $message = $e->getMessage();

            return $this->json([
                'success' => false,
                'error_code' => preg_match('/unavailable|stock/i', $message) ? 'OUT_OF_STOCK' : 'ORDER_FAILED',
                'message' => $message,
            ], 409);
        } catch (\Throwable $e) {
            Log::error('PLACE_ORDER_E04', ['error' => $e->getMessage()]);

            return $this->json(['success' => false, 'message' => 'Unable to place order'], 500);
        }

        if (($result['success'] ?? null) === false) {
            $code = (string) ($result['error_code'] ?? 'ORDER_FAILED');

            return $this->json($result, $code === 'ORDER_COOLDOWN' ? 429 : 403);
        }

        $metaServerOrderPlaced = OrderEffects::afterOrderPlaced($result, OrderEffects::record($payload), $data['phone'], $request->userAgent());

        // Meta must never hold up or fail an order.
        $metaPurchase = false;
        try {
            if (is_string($result['orderId'] ?? null)) {
                $isNew = ($result['idempotent'] ?? null) === false;
                $metaPurchase = $isNew ? InstantPurchase::mark($result['orderId']) : InstantPurchase::marked($result['orderId']);
                if ($isNew && $metaPurchase) {
                    // Runs after the OrderPlaced task above, which saves the checkout page and place on the order.
                    Background::run('META_PURCHASE_E01', fn () => FbPurchaseEvent::deliver($result['orderId']));
                }
            }
        } catch (\Throwable) {
            Log::error('META_PURCHASE_E02');
        }

        $response = $this->json($result + ['metaServerOrderPlaced' => $metaServerOrderPlaced, 'metaPurchase' => $metaPurchase]);
        if (is_string($result['customerId'] ?? null) && ($cookie = \App\Support\Meta\ReturningCustomer::cookie($result['customerId'], $request->getHost()))) {
            $response->headers->setCookie($cookie); // httpOnly; only the signed customer ID
        }

        return $response;
    }

    /** Same rules as the Deno validate() (formerly a zod schema). @return array{0: array, 1: array<string, list<string>>} */
    public static function validate(mixed $raw): array
    {
        $errors = [];
        $add = function (string $field, string $message) use (&$errors) {
            $errors[$field][] = $message;
        };
        $body = is_array($raw) && ! array_is_list($raw) ? $raw : [];
        $len = fn (string $s) => self::jsLength($s);
        $num = fn (array $a, string $k) => self::jsNumber(array_key_exists($k, $a) ? $a[$k] : self::undefined());

        $optionalText = function (string $field, int $max) use ($body, $add, $len): ?string {
            $v = $body[$field] ?? null;
            if ($v === null) {
                return null;
            }
            if (! is_string($v)) {
                $add($field, 'Expected string');

                return null;
            }
            if ($len($v) > $max) {
                $add($field, "Must be at most $max characters");
            }

            return $v;
        };
        $requiredTrimmed = function (string $field, int $min, int $max) use ($body, $add, $len): string {
            $v = $body[$field] ?? null;
            if (! is_string($v)) {
                $add($field, 'Required');

                return '';
            }
            $t = self::jsTrim($v);
            if ($len($t) < $min) {
                $add($field, "Must be at least $min characters");
            }
            if ($len($t) > $max) {
                $add($field, "Must be at most $max characters");
            }

            return $t;
        };

        $requestId = is_string($body['request_id'] ?? null) ? $body['request_id'] : '';
        if (! preg_match(self::UUID, $requestId)) {
            $add('request_id', 'Invalid id');
        }
        $name = $requiredTrimmed('name', 2, 200);
        $address = $requiredTrimmed('address', 10, 1000);
        $phone = is_string($body['phone'] ?? null) ? $body['phone'] : '';
        if ($len($phone) < 10 || $len($phone) > 20) {
            $add('phone', 'Invalid mobile number');
        }
        $notes = $optionalText('notes', 2000);
        $deviceId = $optionalText('device_id', 200);
        $fbClickId = $optionalText('fb_click_id', 500);
        $fbp = $optionalText('fbp', 500);
        $fbc = $optionalText('fbc', 500);
        $landingSlug = is_string($body['landing_slug'] ?? null) ? mb_substr($body['landing_slug'], 0, 120) : null; // never blocks an order
        $coupon = $optionalText('coupon_code', 40);
        $bumpOffer = is_string($body['bump_offer_id'] ?? null) ? mb_substr($body['bump_offer_id'], 0, 40) : null; // the add-on the customer ticked; the server prices it

        $zone = $body['shipping_zone'] ?? null;
        if ($zone !== 'inside_dhaka' && $zone !== 'outside_dhaka') {
            $add('shipping_zone', 'Invalid delivery area');
        }

        $items = [];
        $rawItems = $body['items'] ?? null;
        if (! is_array($rawItems) || ! array_is_list($rawItems) || count($rawItems) < 1 || count($rawItems) > 100) {
            $add('items', 'Cart is empty or too large');
        } else {
            foreach ($rawItems as $entry) {
                $entry = is_array($entry) ? $entry : [];
                $productId = is_string($entry['product_id'] ?? null) ? $entry['product_id'] : '';
                $quantity = $num($entry, 'quantity');
                if (! preg_match(self::UUID, $productId)) {
                    $add('items', 'Invalid product');
                }
                if (! self::isInteger($quantity) || $quantity < 1 || $quantity > 100) {
                    $add('items', 'Invalid quantity');
                }
                $size = is_string($entry['size'] ?? null) ? $entry['size'] : null;
                $color = is_string($entry['color'] ?? null) ? $entry['color'] : null;
                if (($size && $len($size) > 100) || ($color && $len($color) > 100)) {
                    $add('items', 'Invalid variant');
                }
                $items[] = ['product_id' => $productId, 'quantity' => self::isInteger($quantity) ? (int) $quantity : $quantity,
                    'size' => $size, 'color' => $color];
            }
        }

        $requiresAdvance = $body['requires_advance_payment'] ?? null;
        if (! is_bool($requiresAdvance)) {
            $add('requires_advance_payment', 'Expected boolean');
        }
        $isFlagged = $body['is_flagged'] ?? null;
        if (! is_bool($isFlagged)) {
            $add('is_flagged', 'Expected boolean');
        }
        $advance = $num($body, 'advance_payment_amount');
        if (! is_finite($advance) || $advance < 0 || $advance > 10_000_000) {
            $add('advance_payment_amount', 'Invalid amount');
        }
        $risk = $num($body, 'risk_score');
        if (! self::isInteger($risk) || $risk < 0 || $risk > 100) {
            $add('risk_score', 'Invalid risk score');
        }

        if ($errors) {
            return [[], $errors];
        }

        return [[
            'request_id' => $requestId, 'name' => $name, 'phone' => $phone, 'address' => $address, 'notes' => $notes,
            'shipping_zone' => $zone, 'items' => $items, 'device_id' => $deviceId,
            'requires_advance_payment' => $requiresAdvance, 'advance_payment_amount' => $advance + 0,
            'risk_score' => (int) $risk, 'is_flagged' => $isFlagged,
            'fb_click_id' => $fbClickId, 'fbp' => $fbp, 'fbc' => $fbc, 'coupon_code' => $coupon, 'bump_offer_id' => $bumpOffer, 'landing_slug' => $landingSlug,
            'source' => is_array($body['source'] ?? null) ? $body['source'] : null,
        ], []];
    }

    /** Stands for a missing key (JavaScript undefined, which Number() turns into NaN, unlike null → 0). */
    private static function undefined(): object
    {
        static $u;

        return $u ??= new \stdClass;
    }

    /** JavaScript Number(x). */
    private static function jsNumber(mixed $v): float
    {
        return match (true) {
            $v === self::undefined() => NAN,
            $v === [] => 0.0,
            is_int($v), is_float($v) => (float) $v,
            is_bool($v) => $v ? 1.0 : 0.0,
            $v === null => 0.0,
            is_string($v) => ($t = self::jsTrim($v)) === '' ? 0.0 : (is_numeric($t) ? (float) $t : NAN),
            default => NAN, // undefined, objects, arrays with >1 element
        };
    }

    private static function isInteger(float $n): bool
    {
        return is_finite($n) && floor($n) === $n;
    }

    /** String.prototype.trim(): all Unicode whitespace and line terminators. */
    private static function jsTrim(string $s): string
    {
        return preg_replace('/^[\s\x{FEFF}\x{A0}]+|[\s\x{FEFF}\x{A0}]+$/u', '', $s) ?? trim($s);
    }

    /** String length in UTF-16 code units, as JavaScript counts it. */
    private static function jsLength(string $s): int
    {
        return intdiv(strlen((string) mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
    }
}
