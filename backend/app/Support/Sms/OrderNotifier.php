<?php

namespace App\Support\Sms;

use App\Support\Db\Rows;
use App\Support\Rest\Values;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Port of order-status-notification's handler (everything after authentication). $internal is true
 * only for the server itself — the new-order dispatch from place-order and the delayed incomplete-order
 * job — exactly where the Deno function accepted the HMAC-signed internal call.
 *
 * @return array{0: int, 1: array} HTTP status and JSON body, as the function answered.
 */
final class OrderNotifier
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public static function handle(mixed $input, bool $internal): array
    {
        try {
            $result = self::run($input, $internal);
        } catch (\Throwable $e) {
            Log::error('ORDER_STATUS_NOTIFICATION_E04', ['error' => $e->getMessage()]);
            $result = [500, ['error' => 'Internal server error', 'details' => $e->getMessage() ?: 'Unknown error']];
        }
        // The WhatsApp copy, after the SMS (an admin alert may first look up the courier rating). Queued,
        // independent of the SMS settings, never throws.
        \App\Support\WhatsApp\WhatsAppOrders::notify($input, $internal);
        \App\Support\Mail\SiteMail::notifyOrder($input, $internal);

        return $result;
    }

    private static function run(mixed $input, bool $internal): array
    {
        $has = fn (string $k) => is_array($input) && array_key_exists($k, $input);
        if (! is_array($input) || (array_is_list($input) && $input !== []) || ! is_string($input['new_status'] ?? null)
            || ($has('order_id') && (! is_string($input['order_id']) || ! preg_match(self::UUID, $input['order_id'])))
            || ($has('order_number') && (! is_string($input['order_number']) || SmsText::utf16Length($input['order_number']) > 100))
            || ($has('tracking_code') && (! is_string($input['tracking_code']) || SmsText::utf16Length($input['tracking_code']) > 200))
            || ($has('order_created') && ! is_bool($input['order_created']))) {
            return [400, ['error' => 'Invalid notification request']];
        }
        $orderId = $input['order_id'] ?? null;
        $orderNumber = $input['order_number'] ?? null;
        $newStatus = $input['new_status'];
        $trackingCode = $input['tracking_code'] ?? null;
        $orderCreated = $input['order_created'] ?? null;

        if ((! $orderId && ! $orderNumber) || $newStatus === '') {
            return [400, ['error' => 'order_id or order_number, and new_status are required']];
        }

        $template = SmsText::hasStatus($newStatus);
        if (! $template && $newStatus !== 'abandoned') {
            return [200, ['message' => 'No notification configured for this status']];
        }

        $config = self::setting('sms_config');
        if (! $config) {
            return [200, ['success' => true, 'skipped' => true, 'message' => 'SMS not configured, skipped']];
        }
        if (empty($config['is_enabled'])) {
            return [200, ['success' => true, 'skipped' => true, 'message' => 'SMS notifications disabled']];
        }
        if (empty($config['api_key']) || empty($config['sender_id'])) {
            return [400, ['success' => false, 'error' => 'SMS provider configuration incomplete']];
        }

        $q = DB::table('orders')->select(['id', 'order_number', 'customer_name', 'customer_phone', 'customer_address', 'total',
            'tracking_code', 'courier_id', 'consignment_id', 'status', 'is_deleted', 'created_at']);
        $orderId ? $q->where('id', strtolower($orderId)) : $q->where('order_number', $orderNumber ?? '');
        $found = $q->limit(2)->get();
        if ($found->count() !== 1) { // .single(): exactly one row
            return [404, ['error' => 'Order not found']];
        }
        $order = $found[0];

        if ((int) $order->is_deleted || $order->status !== $newStatus) {
            return [200, ['success' => true, 'skipped' => true, 'message' => 'Order status changed; stale notification skipped']];
        }
        if ($newStatus === 'abandoned') {
            if (! $internal || ! SmsPolicy::incompleteAlertEligible($order)) {
                return [200, ['success' => true, 'skipped' => true, 'message' => 'Incomplete alert is not due']];
            }
            self::sendAdminNotifications($order, $config, true);

            return [200, ['success' => true]];
        }

        $adminError = null;
        if ($orderCreated && $internal && $newStatus === 'pending') {
            try {
                self::sendAdminNotifications($order, $config, false);
            } catch (\Throwable $e) {
                $adminError = $e->getMessage() ?: 'Admin SMS failed';
            }
        }
        // Customer status selection must not disable independent admin alerts.
        if (is_array($config['notify_on'] ?? null) && array_is_list($config['notify_on']) && ! in_array($newStatus, $config['notify_on'], true)) {
            return [$adminError ? 502 : 200, self::clean(['success' => ! $adminError, 'skipped' => ! $adminError, 'error' => $adminError,
                'message' => 'Customer SMS disabled for this status'])];
        }
        $customerType = 'order_'.$newStatus;
        $sent = DB::table('sms_logs')->where('order_id', $order->id)->where('type', $customerType)->where('status', 'sent')->exists();
        if ($sent) {
            return [$adminError ? 502 : 200, self::clean(['success' => ! $adminError, 'skipped' => ! $adminError, 'error' => $adminError])];
        }

        $courierCode = $order->courier_id ? DB::table('couriers')->where('id', $order->courier_id)->value('code') : null;
        $tc = ($trackingCode !== null && $trackingCode !== '') ? $trackingCode : $order->tracking_code;
        // Only courier-specific links are worth SMS space; otherwise the message points to the site.
        $link = '';
        if ($tc && $courierCode) {
            $link = match ($courierCode) {
                'steadfast' => "https://steadfast.com.bd/t/$tc",
                'pathao' => 'https://merchant.pathao.com/tracking?consignment_id='.($order->consignment_id ?: $tc),
                'redx' => "https://redx.com.bd/track-parcel/?trackingId=$tc",
                default => '',
            };
        }
        $message = SmsText::status($newStatus, ($config['language'] ?? null) === 'bn' ? 'bn' : 'en', [
            'name' => $order->customer_name, 'orderNumber' => $order->order_number,
            'trackingCode' => $tc ?: null, 'trackingLink' => $link,
        ])['text'];

        try {
            $phone = SmsPolicy::normalizePhone((string) $order->customer_phone);
            $result = BulkSmsBd::send($phone, $message, (string) $config['api_key'], (string) $config['sender_id']);
        } catch (\InvalidArgumentException $e) {
            Log::error('ORDER_STATUS_NOTIFICATION_E01');
            $result = ['success' => false, 'response' => null, 'error' => $e->getMessage()];
        }
        self::log($order, (string) $order->customer_phone, $message, $result, $customerType);

        $ok = $result['success'] && ! $adminError;

        return [$ok ? 200 : 502, self::clean([
            'success' => $ok,
            'message' => $result['success'] ? 'Notification sent' : 'Failed to send notification',
            'error' => ($result['error'] ?? null) ?: $adminError,
        ])];
    }

    /** New-order / incomplete-order alert to every admin phone, once per phone (sms_logs dedupe). */
    private static function sendAdminNotifications(object $order, array $smsConfig, bool $incomplete): void
    {
        try {
            $cfg = self::setting('admin_notification_config');
            if (! $cfg) {
                throw new \RuntimeException('Admin SMS recipients are not configured');
            }
            if (empty($cfg['is_enabled'])) {
                return;
            }
            $phones = is_array($cfg['phones'] ?? null) ? $cfg['phones'] : [];
            if ($phones === []) {
                throw new \RuntimeException('Admin SMS recipient list is empty');
            }
            $type = $incomplete ? 'admin_incomplete_alert' : 'admin_alert';
            $message = SmsText::adminOrder((string) $order->order_number, $order->customer_name, Values::number((string) $order->total),
                $order->customer_address, $incomplete)['text'];
            $list = array_values(array_unique(array_map([SmsPolicy::class, 'normalizePhone'],
                array_filter($phones, fn ($p) => is_string($p) && trim($p) !== ''))));
            $failed = false;
            foreach ($list as $phone) {
                $sent = DB::table('sms_logs')->where('order_id', $order->id)->where('type', $type)->where('phone', $phone)->where('status', 'sent')->exists();
                if ($sent) {
                    continue;
                }
                $result = BulkSmsBd::send($phone, $message, (string) $smsConfig['api_key'], (string) $smsConfig['sender_id']);
                self::log($order, $phone, $message, $result, $type);
                if (! $result['success']) {
                    $failed = true;
                }
            }
            if ($failed) {
                throw new \RuntimeException('One or more admin SMS messages failed; check SMS logs');
            }
        } catch (\Throwable $e) {
            Log::error('ORDER_STATUS_NOTIFICATION_E03');
            throw $e;
        }
    }

    private static function log(object $order, string $phone, string $message, array $result, string $type): void
    {
        Rows::insert('sms_logs', [
            'order_id' => $order->id, 'order_number' => $order->order_number, 'phone' => $phone, 'phone_number' => $phone,
            'message' => $message, 'status' => $result['success'] ? 'sent' : 'failed', 'provider_response' => $result['response'],
            'error_message' => ($result['error'] ?? null) ?: null, 'sent_at' => $result['success'] ? now('UTC')->format('Y-m-d H:i:s.u') : null,
            'type' => $type, 'sms_type' => $type,
        ]);
    }

    public static function setting(string $key): ?array
    {
        $raw = DB::table('site_settings')->where('key', $key)->value('value');
        if ($raw === null) {
            return null;
        }
        $v = json_decode((string) $raw, true);
        // `!row?.value` in JavaScript: null, false, 0 and "" count as missing; {} and [] do not.
        if ($v === null || $v === false || $v === 0 || $v === 0.0 || $v === '') {
            return null;
        }

        return is_array($v) ? $v : [];
    }

    /** JSON.stringify drops undefined fields: an absent error is left out, not null. */
    private static function clean(array $body): array
    {
        return array_filter($body, fn ($v) => $v !== null);
    }
}
