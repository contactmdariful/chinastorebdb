<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use App\Support\Sms\SmsText;
use App\Support\Rest\Values;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/uddoktapay (advance payment). Off unless Settings → Payment Gateway is
 * enabled (it is off on the live site). Fixed against the live code:
 *  - the payment row uses the real column `method` (the live insert used `payment_method`, which does
 *    not exist, so no payment could ever be verified);
 *  - "webhook" no longer trusts the request body: the invoice is re-checked with UddoktaPay's
 *    verify-payment API and only a COMPLETED invoice for that same order marks it paid.
 */
final class Uddoktapay extends EdgeFunction
{
    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version']
            + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        try {
            $config = json_decode((string) DB::table('site_settings')->where('key', 'payment_gateway')->value('value'), true);
            if (! is_array($config) || empty($config['is_enabled'])) {
                return $this->json(['success' => false, 'message' => 'Online payments are not enabled'], 400);
            }
            $secrets = json_decode((string) DB::table('site_settings')->where('key', 'payment_gateway_secrets')->value('value'), true);
            $secrets = is_array($secrets) ? $secrets : [];
            $apiKey = ($secrets['uddoktapay_api_key'] ?? null) ?: ($config['uddoktapay_api_key'] ?? null);
            $apiUrl = ($config['uddoktapay_api_url'] ?? null) ?: (($secrets['uddoktapay_api_url'] ?? null) ?: 'https://sandbox.uddoktapay.com/api');
            if (! $apiKey) {
                return $this->json(['success' => false, 'message' => 'UddoktaPay API key not configured. Please configure it in Settings > Payment Gateway.'], 500);
            }
            $body = json_decode($request->getContent(), true);
            $body = is_array($body) ? $body : [];
            $action = ($body['action'] ?? null) ?: $request->query('action');
            $api = fn (string $url, array $data) => Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => $apiKey, 'Accept' => 'application/json'])->asJson()->post($url, $data);

            return match ($action) {
                'create' => $this->create($body, $apiUrl, $api),
                'mark_failed' => $this->markFailed($body),
                'verify' => $this->verify($body, $apiUrl, $api),
                'webhook' => $this->webhook($body, $apiUrl, $api),
                default => $this->json(['success' => false, 'message' => 'Invalid action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('UDDOKTAPAY_E03', ['error' => $e->getMessage()]);

            return $this->json(['success' => false, 'message' => 'An internal error occurred'], 500);
        }
    }

    private function create(array $b, string $apiUrl, callable $api): Response
    {
        $orderId = $b['order_id'] ?? null;
        $amount = $b['amount'] ?? null;
        if (! $orderId || ! $amount) {
            return $this->json(['success' => false, 'message' => 'Missing required fields'], 400);
        }
        $o = DB::table('orders')->where('id', $orderId)->first(['id', 'advance_payment_amount', 'advance_payment_status', 'requires_advance_payment']);
        if (! $o) {
            return $this->json(['success' => false, 'message' => 'Invalid order'], 400);
        }
        if (! (int) $o->requires_advance_payment || $o->advance_payment_status === 'paid') {
            return $this->json(['success' => false, 'message' => 'Payment not required or already paid'], 400);
        }
        if ((float) $o->advance_payment_amount && abs((float) $amount - (float) $o->advance_payment_amount) > 0.01) {
            return $this->json(['success' => false, 'message' => 'Amount mismatch'], 400);
        }
        $cancel = $b['cancel_url'] ?? null;
        $data = array_filter([
            'full_name' => ($b['customer_name'] ?? null) ?: 'Customer',
            'email' => ($b['customer_email'] ?? null) ?: 'customer@example.com',
            'amount' => is_float($amount) ? (string) $amount : (string) $amount,
            'metadata' => ['order_id' => $orderId],
            'redirect_url' => $b['redirect_url'] ?? null,
            'return_type' => 'GET',
            'cancel_url' => $cancel ? "$cancel?order_id=$orderId" : null,
            'webhook_url' => rtrim((string) config('app.url'), '/').'/functions/v1/uddoktapay?action=webhook',
        ], fn ($v) => $v !== null);
        $url = str_ends_with($apiUrl, '/api') ? "$apiUrl/checkout-v2" : rtrim($apiUrl, '/').'/api/checkout-v2';
        $result = $api($url, $data)->json();
        if (is_array($result) && ! empty($result['status']) && ! empty($result['payment_url'])) {
            Rows::insert('payments', ['order_id' => $orderId, 'amount' => $amount, 'method' => 'uddoktapay',
                'transaction_id' => $result['invoice_id'] ?? null, 'status' => 'pending', 'gateway_response' => $result]);

            return $this->json(['success' => true, 'payment_url' => $result['payment_url'], 'invoice_id' => $result['invoice_id'] ?? null]);
        }

        return $this->json(['success' => false, 'message' => (is_array($result) ? ($result['message'] ?? null) : null) ?: 'Failed to create payment'], 400);
    }

    private function markFailed(array $b): Response
    {
        $orderId = $b['order_id'] ?? null;
        if (! $orderId) {
            return $this->json(['success' => false, 'message' => 'Order ID required'], 400);
        }
        $o = DB::table('orders')->where('id', $orderId)->first(['id', 'advance_payment_status', 'requires_advance_payment']);
        if (! $o) {
            return $this->json(['success' => false, 'message' => 'Invalid order'], 400);
        }
        if (! (int) $o->requires_advance_payment || $o->advance_payment_status === 'paid') {
            return $this->json(['success' => false, 'message' => 'Cannot mark as failed - payment not required or already paid'], 400);
        }
        Rows::update('orders', ['id' => $orderId], ['advance_payment_status' => 'failed']);
        Rows::update('payments', ['order_id' => $orderId, 'status' => 'pending'], ['status' => 'failed']);
        if (! empty($b['retry_url'])) {
            $this->paymentFailedSms($orderId);
        }

        return $this->json(['success' => true, 'message' => 'Payment marked as failed and SMS sent']);
    }

    private function verify(array $b, string $apiUrl, callable $api): Response
    {
        $invoice = $b['invoice_id'] ?? null;
        if (! $invoice) {
            return $this->json(['success' => false, 'message' => 'Invoice ID required'], 400);
        }
        $payment = DB::table('payments')->where('transaction_id', $invoice)->where('status', 'pending')->first(['id', 'order_id']);
        if (! $payment) {
            return $this->json(['success' => false, 'message' => 'Invalid or already processed invoice'], 400);
        }
        $result = $api("$apiUrl/verify-payment", ['invoice_id' => $invoice])->json();
        if (($result['status'] ?? null) === 'COMPLETED') {
            $number = $this->markPaid($payment->order_id, (string) $invoice, $result);

            return $this->json(['success' => true, 'status' => 'COMPLETED', 'order_number' => $number]);
        }

        return $this->json(array_filter(['success' => false, 'status' => $result['status'] ?? null, 'message' => $result['message'] ?? null], fn ($v) => $v !== null));
    }

    private function webhook(array $b, string $apiUrl, callable $api): Response
    {
        $invoice = $b['invoice_id'] ?? null;
        $orderId = is_array($b['metadata'] ?? null) ? ($b['metadata']['order_id'] ?? null) : null;
        if (($b['status'] ?? null) === 'COMPLETED' && $orderId && $invoice) {
            // Never trust the posted body: ask UddoktaPay about this invoice.
            $verified = $api("$apiUrl/verify-payment", ['invoice_id' => $invoice])->json();
            $verifiedOrder = is_array($verified['metadata'] ?? null) ? ($verified['metadata']['order_id'] ?? null) : null;
            if (($verified['status'] ?? null) === 'COMPLETED' && (string) $verifiedOrder === (string) $orderId) {
                $this->markPaid((string) $orderId, (string) $invoice, $verified);
            } else {
                Log::error('UDDOKTAPAY_WEBHOOK_UNVERIFIED');
            }
        }

        return $this->json(['success' => true]);
    }

    private function markPaid(string $orderId, string $invoice, array $gateway): ?string
    {
        DB::transaction(function () use ($orderId, $invoice, $gateway) {
            Rows::update('payments', ['transaction_id' => $invoice], ['status' => 'completed', 'gateway_response' => $gateway]);
            Rows::update('orders', ['id' => $orderId], ['advance_payment_status' => 'paid', 'payment_transaction_id' => $invoice, 'status' => 'confirmed']);
        });

        return DB::table('orders')->where('id', $orderId)->value('order_number');
    }

    /** Payment failed SMS through send-sms's path (logged in sms_logs). */
    private function paymentFailedSms(string $orderId): void
    {
        try {
            $o = DB::table('orders')->where('id', $orderId)->first(['id', 'order_number', 'customer_name', 'customer_phone', 'advance_payment_amount']);
            $config = OrderNotifier::setting('sms_config');
            if (! $o || ! $config || empty($config['is_enabled'])) {
                return;
            }
            $message = SmsText::paymentFailed((string) $o->order_number, Values::number((string) ($o->advance_payment_amount ?? 0)), $o->customer_name)['text'];
            $r = BulkSmsBd::send(SmsPolicy::formatLoose((string) $o->customer_phone), $message, (string) ($config['api_key'] ?? ''), (string) ($config['sender_id'] ?? ''), false);
            Rows::insert('sms_logs', ['order_id' => $o->id, 'order_number' => $o->order_number, 'phone' => $o->customer_phone, 'phone_number' => $o->customer_phone,
                'message' => $message, 'status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => $r['response'],
                'error_message' => ($r['error'] ?? null) ?: null, 'sent_at' => $r['success'] ? now('UTC')->format('Y-m-d H:i:s.u') : null]);
        } catch (\Throwable) {
            Log::error('UDDOKTAPAY_E01');
        }
    }
}
