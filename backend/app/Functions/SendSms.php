<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/** Port of supabase/functions/send-sms: staff sends one free-text SMS (test SMS, manual message). */
final class SendSms extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        try {
            $in = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $in = is_array($in) ? $in : [];
            $phone = $in['phone'] ?? null;
            $message = $in['message'] ?? null;
            $orderId = ($in['order_id'] ?? null) ?: null;
            $orderNumber = ($in['order_number'] ?? null) ?: null;
            if (! $phone || ! $message) {
                return $this->json(['error' => 'Phone and message are required'], 400);
            }
            $log = fn (array $row) => Rows::insert('sms_logs', ['order_id' => $orderId, 'order_number' => $orderNumber,
                'phone' => $phone, 'phone_number' => $phone, 'message' => $message] + $row);

            $config = OrderNotifier::setting('sms_config');
            if ($config === null) {
                $log(['status' => 'failed', 'error_message' => 'SMS not configured']);

                return $this->json(['error' => 'SMS service not configured'], 400);
            }
            if (empty($config['is_enabled'])) {
                return $this->json(['error' => 'SMS notifications are disabled'], 400);
            }
            $result = BulkSmsBd::send(SmsPolicy::formatLoose((string) $phone), (string) $message,
                (string) ($config['api_key'] ?? ''), (string) ($config['sender_id'] ?? ''), false);
            if (! $result['success'] && $result['response'] === null) {
                Log::error('SEND_SMS_E01');
            }
            $log(['status' => $result['success'] ? 'sent' : 'failed', 'provider_response' => $result['response'],
                'error_message' => ($result['error'] ?? null) ?: null,
                'sent_at' => $result['success'] ? now('UTC')->format('Y-m-d H:i:s.u') : null]);

            if (! $result['success']) {
                return $this->json(['error' => $result['error'], 'details' => $result['response']], 500);
            }

            return $this->json(['success' => true, 'response' => $result['response']]);
        } catch (\Throwable $e) {
            Log::error('SEND_SMS_E03', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error', 'details' => $e->getMessage() ?: 'Unknown error'], 500);
        }
    }
}
