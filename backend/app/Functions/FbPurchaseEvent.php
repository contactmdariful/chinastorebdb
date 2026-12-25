<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Meta\InstantPurchase;
use App\Support\Meta\MetaCapi;
use App\Support\Meta\MetaMatching;
use App\Support\Orders\OrderEffects;
use App\Support\Rest\Values;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/fb-purchase-event: the one Meta "Purchase" per confirmed order, sent by
 * staff (on confirmation). Stable event id purchase_<order id>, so Meta deduplicates it with the
 * browser Pixel; never resent once Meta accepted it (except the one-time "with customer details" fix).
 */
final class FbPurchaseEvent extends EdgeFunction
{
    public const PURCHASE_SEND_FROM = '2026-11-21T18:00:00Z';

    public const ELIGIBLE = ['confirmed', 'shipped', 'delivered'];

    public function handle(Request $request, string $subpath): Response
    {
        try {
            $body = json_decode($request->getContent(), true);
            $body = is_array($body) ? $body : [];
            $orderId = is_string($body['order_id'] ?? null) ? $body['order_id'] : '';
            if (! preg_match('/^[0-9a-f-]{36}$/i', $orderId)) {
                return $this->json(['error' => 'order_id is required', 'reason' => 'invalid_request'], 400);
            }
            $orderId = strtolower($orderId);

            // Only signed-in staff may send a Purchase; a customer or anonymous caller never can.
            $user = $request->user();
            if (! $user) {
                return $this->json(['error' => 'Sign in as staff to send Purchase events', 'reason' => 'not_authorized'], 401);
            }
            if ($user->access()->roles === []) {
                return $this->json(['error' => 'Only staff can send Purchase events', 'reason' => 'not_authorized'], 403);
            }

            [$code, $out] = self::deliver($orderId, ($body['with_customer_details'] ?? null) === true);

            return $this->json($out, $code);
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage() ?: 'Internal error'], 500);
        }
    }

    /**
     * Sends this order's Purchase (the checks, matching and recording of the original function). Used by staff through
     * handle() and by the server's own catch-up (zabely:send-purchases), so a Purchase no longer depends on a staff
     * browser tab staying open. Returns [HTTP status, JSON body].
     *
     * @return array{0: int, 1: array}
     */
    public static function deliver(string $orderId, bool $withDetails = false): array
    {
        try {
            $existing = DB::table('fb_purchase_events')->where('order_id', $orderId)->first(['id', 'status', 'retry_count', 'event_id', 'payload']);
            $hasPhone = false;
            if ($existing && $existing->payload) {
                $p = json_decode((string) $existing->payload, true);
                $hasPhone = is_array($p) && isset($p['user_data']) && is_array($p['user_data']) && array_key_exists('ph', $p['user_data']) && $p['user_data']['ph'] !== null;
            }
            // Owner-approved one-time correction: a Purchase that reached Meta without the customer's
            // phone may be sent once more with customer details under a new, fixed ID (purchase_<id>_cd).
            $detailsResend = $withDetails && $existing?->status === 'sent' && ! $hasPhone && ! str_ends_with((string) $existing->event_id, '_cd');
            if ($existing?->status === 'sent' && ! $detailsResend) {
                InstantPurchase::confirmed($orderId); // staff just confirmed an order whose Purchase already went
                return [200, ['message' => 'Purchase event already sent', 'status' => 'already_sent', 'event_id' => $existing->id]];
            }

            $order = DB::table('orders')->where('id', $orderId)->first();
            if (! $order) {
                return [404, ['error' => 'Order not found']];
            }
            // Never report cancelled, pending, incomplete, returned or trashed orders as purchases.
            $instant = ! empty($order->meta_purchase_instant);
            if ((int) $order->is_deleted || ! (in_array($order->status, self::ELIGIBLE, true) || ($instant && $order->status === 'pending'))) {
                return [200, ['success' => false, 'status' => 'skipped', 'reason' => 'Order status "'.$order->status.'" is not a purchase']];
            }
            $items = DB::table('order_items')->where('order_id', $orderId)->orderBy('created_at')->orderBy('id')
                ->get(['product_id', 'product_name', 'product_price', 'quantity', 'total']);
            $customer = $order->customer_id ? DB::table('customers')->where('id', $order->customer_id)->first(['email', 'city', 'area']) : null;

            $rows = DB::table('site_settings')->whereIn('key', ['meta_tracking_config', 'meta_tracking_secrets'])->pluck('value', 'key');
            if (! isset($rows['meta_tracking_config'])) {
                self::record($orderId, $existing, 'failed', null, null, 'Meta tracking config not found');

                return [404, ['error' => 'Meta tracking config not found']];
            }
            $config = json_decode((string) $rows['meta_tracking_config'], true);
            $config = is_array($config) ? $config : [];
            $secrets = isset($rows['meta_tracking_secrets']) ? json_decode((string) $rows['meta_tracking_secrets'], true) : [];
            $secrets = is_array($secrets) ? $secrets : [];
            $pixel = ($config['pixel_id'] ?? null) ?: null;
            $dataset = ($config['dataset_id'] ?? null) ?: null;
            $token = (($secrets['capi_access_token'] ?? null) ?: ($config['capi_access_token'] ?? null)) ?: null;
            $siteUrl = ($config['site_url'] ?? null) ?: 'https://chinastorebdb.com';
            if (($config['server_capi_enabled'] ?? null) !== true) {
                return [400, ['error' => 'Server CAPI is switched off in Settings → Meta', 'reason' => 'configuration']];
            }
            if (! $pixel || ! $token) {
                self::record($orderId, $existing, 'failed', null, null, 'Pixel ID or Access Token not configured');

                return [400, ['error' => 'Pixel ID or Access Token not configured']];
            }
            // Owner-scoped window: only orders placed from 22 Nov 2026 (Bangladesh time) onward.
            if (Carbon::parse($order->created_at, 'UTC')->lt(Carbon::parse(self::PURCHASE_SEND_FROM))) {
                return [200, ['success' => false, 'status' => 'skipped', 'reason' => 'Earlier orders are not resent']];
            }

            $eventId = $detailsResend || str_ends_with((string) ($existing->event_id ?? ''), '_cd') ? "purchase_{$orderId}_cd" : "purchase_$orderId";
            // Event time = when the order was really confirmed (staff recovery included), else when placed.
            $confirmed = $instant ? null : DB::table('order_events')->where('order_id', $orderId)->where('field', 'status')->where('new_value', 'confirmed')
                ->orderBy('created_at')->value('created_at');
            $confirmedMs = (int) floor((float) Carbon::parse($confirmed ?? $order->created_at, 'UTC')->format('U.u') * 1000);
            $nowMs = (int) floor(microtime(true) * 1000);
            if ($nowMs - $confirmedMs > 7 * 24 * 3600 * 1000 - 3600 * 1000) {
                self::record($orderId, $existing, 'failed', null, null, 'Order is older than 7 days; Meta no longer accepts this Purchase');

                return [400, ['error' => 'Meta only accepts Purchases from the last 7 days', 'reason' => 'too_old']];
            }
            $eventTime = intdiv(min($confirmedMs, $nowMs), 1000);

            $matching = ($config['purchase_customer_matching'] ?? null) === true;
            if ($detailsResend && (! $matching || ! $order->customer_phone)) {
                return [400, ['error' => 'Customer matching is off or this order has no phone number', 'reason' => 'configuration']];
            }
            $geo = $order->geo_district ? ['district' => $order->geo_district, 'postcode' => $order->geo_postcode] : null;
            $n = MetaMatching::normalizeCustomer(['name' => $order->customer_name, 'phone' => $order->customer_phone,
                'address' => ($order->customer_address ?: ($customer->city ?? null)), 'shippingZone' => $order->shipping_zone]);
            $n = MetaMatching::withPlace($n, $geo, $order->customer_address ?: ($customer->city ?? null), $order->shipping_zone);
            if (empty($n['ct']) && ! empty($customer?->city)) {
                $city = MetaMatching::normalizeCustomer(['address' => $customer->city]);
                if (! empty($city['ct'])) {
                    $n['ct'] = $city['ct'];
                }
                if (! empty($city['st'])) {
                    $n['st'] = $city['st'];
                }
            }
            $userData = [];
            if ($matching) {
                foreach (['ph', 'fn', 'ln', 'ct', 'st', 'zp'] as $k) {
                    if (! empty($n[$k])) {
                        $userData[$k] = [MetaMatching::hash($n[$k])];
                    }
                }
                if (! empty($customer?->email)) {
                    $userData['em'] = [MetaMatching::hash($customer->email)];
                }
                // Same device identity as browser/CFC/OrderPlaced; legacy rows keep the customer ID.
                if ($external = ($order->device_id ?: $order->customer_id)) {
                    $userData['external_id'] = [MetaMatching::hash($external)];
                }
                // The buyer as a customer: the same second ID as on OrderPlaced.
                if ($cid = MetaMatching::customerId($order->customer_phone)) {
                    $userData['external_id'] = array_values(array_unique([...($userData['external_id'] ?? []), $cid]));
                }
            }
            $userData['country'] = [MetaMatching::hash('bd')];
            $userData = array_merge($userData, MetaMatching::originalVisitor(Rows::json('orders', $order)));

            $contents = $items->map(fn ($i) => ['id' => $i->product_id, 'quantity' => (int) $i->quantity,
                'item_price' => Values::number((string) $i->product_price)])->all();
            $event = [
                'event_name' => 'Purchase',
                'event_time' => $eventTime,
                'event_id' => $eventId,
                'action_source' => 'website',
                'event_source_url' => OrderEffects::sourceUrl($order->meta_checkout_url) ?? OrderEffects::sourceUrl($order->meta_landing_url) ?? "$siteUrl/order-success",
                'user_data' => $userData,
                'custom_data' => [
                    'content_ids' => $items->pluck('product_id')->all(),
                    'contents' => $contents,
                    'content_type' => 'product',
                    'value' => Values::number((string) $order->total),
                    'currency' => 'BDT',
                    'num_items' => (int) $items->sum('quantity'),
                    'order_id' => $order->order_number ?: $order->id,
                ],
            ];
            $endpoint = $dataset ?: $pixel;
            $res = Http::timeout(15)->withBody(json_encode(['data' => [$event]], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), 'application/json')
                ->post(MetaCapi::GRAPH.'/'.$endpoint.'/events?access_token='.$token);
            $meta = json_decode($res->body(), true);
            $meta = is_array($meta) ? $meta : [];
            $status = $res->successful() ? 'sent' : 'failed';
            if ($res->successful()) { // the same Purchase (same event_id) to the additional Pixels
                MetaCapi::fanOut(MetaCapi::extraTargets($config, [$pixel, $dataset]), [$event]);
            }
            \App\Support\Meta\MetaEventLog::write([$event], 'server', $res->successful(), $res->status(), $orderId);
            self::record($orderId, $existing, $status, $event, $meta, $res->successful() ? null : json_encode($meta === [] ? new \stdClass : $meta), $eventId);

            $out = ['success' => $res->successful(), 'status' => $status, 'event_id' => $eventId, 'test_mode' => false];
            if (! $res->successful()) {
                $out['error'] = $meta['error']['message'] ?? 'Meta rejected the event';
            }

            return [$res->successful() ? 200 : 502, $out + ['meta_response' => $meta === [] ? new \stdClass : $meta]];
        } catch (\Throwable $e) {
            return [500, ['error' => $e->getMessage() ?: 'Internal error']];
        }
    }

    /** upsertEvent(): the fb_purchase_events row of this order. */
    private static function record(string $orderId, ?object $existing, string $status, ?array $payload, ?array $response, ?string $error, ?string $eventId = null): void
    {
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        $json = fn ($v) => $v === null ? null : json_encode($v === [] ? new \stdClass : $v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($existing) {
            DB::table('fb_purchase_events')->where('id', $existing->id)->update(array_merge([
                'status' => $status, 'payload' => $json($payload), 'response' => $json($response), 'error_message' => $error,
                'sent_at' => $status === 'sent' ? $now : null, 'retry_count' => ((int) $existing->retry_count) + 1, 'last_retry_at' => $now,
            ], $eventId ? ['event_id' => $eventId] : []));
        } else {
            DB::table('fb_purchase_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'event_id' => $eventId ?: "pending_$orderId",
                'event_name' => 'Purchase', 'status' => $status, 'payload' => $json($payload), 'response' => $json($response), 'error_message' => $error,
                'sent_at' => $status === 'sent' ? $now : null, 'retry_count' => 0]);
        }
    }
}
