<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Payments\GatewayError;
use App\Support\Payments\Gateways;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Online payments through UddoktaPay, SSLCOMMERZ, PayStation and EPS (Settings → Payment Gateways).
 *
 *  POST {action: providers}                     public  — which providers the checkout may offer (no secrets)
 *  POST {action: create, provider, order_id}    public  — start a payment for an existing order, answers {payment_url}
 *  POST {action: status, order_id}              public  — has it been paid? (re-checks a pending payment with the provider)
 *  POST {action: test, provider}                staff   — proves the saved credentials work
 *  ANY  /return/{provider}/{payment_id}/{result}        — where the provider sends the customer back; verifies, then redirects
 *  POST /ipn/{provider}[/{payment_id}]                  — the provider's server notification; verified again, never believed
 *
 * The amount is always taken from the order on the server. A payment is only marked paid after the provider's own API
 * says so for OUR stored transaction id, for at least that amount.
 */
final class PaymentGateway extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        try {
            $parts = array_values(array_filter(explode('/', $subpath), fn ($p) => $p !== ''));
            if (($parts[0] ?? null) === 'return') {
                return $this->back($parts[1] ?? '', $parts[2] ?? '', $parts[3] ?? 'success', $request);
            }
            if (($parts[0] ?? null) === 'ipn') {
                return $this->ipn($parts[1] ?? '', $parts[2] ?? null, $request);
            }
            $body = json_decode($request->getContent(), true);
            $body = is_array($body) ? $body : [];
            $action = $body['action'] ?? $request->query('action');

            return match ($action) {
                'providers' => $this->providers(),
                'create' => $this->create($body, $request),
                'status' => $this->status($body),
                'test' => $this->test($body, $request),
                default => $this->json(['success' => false, 'message' => 'Invalid action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('PAYMENT_GATEWAY_E01', ['error' => $e->getMessage()]);

            return $this->json(['success' => false, 'message' => 'An internal error occurred'], 500);
        }
    }

    private function origin(): string
    {
        return rtrim((string) config('app.url'), '/');
    }

    private function providers(): Response
    {
        $out = [];
        foreach (Gateways::enabled() as $id => $g) {
            $logo = Gateways::str(Gateways::settings($id), 'logo_url');
            $out[] = ['id' => $id, 'label' => $g->label(), 'logo_url' => $logo !== '' ? $logo : null];
        }

        return $this->json(['success' => true, 'providers' => $out]);
    }

    private function create(array $b, Request $request): Response
    {
        $id = (string) ($b['provider'] ?? '');
        $gateway = Gateways::enabled()[$id] ?? null;
        $orderId = $b['order_id'] ?? null;
        if (! $gateway || ! is_string($orderId) || ! Str::isUuid($orderId)) {
            return $this->json(['success' => false, 'message' => 'Online payment is not available'], 400);
        }
        $o = DB::table('orders')->where('id', $orderId)->first(['id', 'order_number', 'customer_name', 'customer_phone', 'customer_address', 'total', 'status',
            'is_deleted', 'created_at', 'payment_status', 'requires_advance_payment', 'advance_payment_status', 'advance_payment_amount']);
        $fresh = $o && \Illuminate\Support\Carbon::parse($o->created_at, 'UTC')->addDays(3)->isFuture();
        if (! $o || (int) $o->is_deleted || in_array($o->status, ['cancelled', 'abandoned'], true) || ! $fresh
            || $o->payment_status === 'paid' || $o->advance_payment_status === 'paid') {
            return $this->json(['success' => false, 'message' => 'This order cannot be paid online'], 400);
        }
        $advance = (int) $o->requires_advance_payment && (float) $o->advance_payment_amount > 0;
        $amount = round((float) ($advance ? $o->advance_payment_amount : $o->total), 2);
        if ($amount <= 0) {
            return $this->json(['success' => false, 'message' => 'Nothing to pay'], 400);
        }

        $paymentId = (string) Str::uuid();
        $host = (string) parse_url($this->origin(), PHP_URL_HOST);
        $base = $this->origin()."/functions/v1/payment-gateway";
        Rows::insert('payments', ['id' => $paymentId, 'order_id' => $o->id, 'amount' => $amount, 'method' => $id, 'status' => 'pending']);
        try {
            $r = $gateway->create([
                'payment_id' => $paymentId, 'order_id' => $o->id, 'order_number' => (string) $o->order_number, 'amount' => $amount,
                'customer' => ['name' => $o->customer_name ?: 'Customer', 'phone' => (string) $o->customer_phone, 'address' => $o->customer_address ?: 'Dhaka',
                    'email' => 'customer@'.($host ?: 'example.com')],
                'success_url' => "$base/return/$id/$paymentId/success", 'fail_url' => "$base/return/$id/$paymentId/fail",
                'cancel_url' => "$base/return/$id/$paymentId/cancel", 'ipn_url' => "$base/ipn/$id/$paymentId",
            ]);
        } catch (GatewayError|\Throwable $e) {
            Log::error('PAYMENT_GATEWAY_CREATE', ['provider' => $id, 'error' => $e->getMessage()]);
            Rows::update('payments', ['id' => $paymentId], ['status' => 'failed', 'gateway_response' => ['error' => $e->getMessage()]]);

            return $this->json(['success' => false, 'message' => 'Could not start the online payment. Please try again or choose Cash on Delivery.'], 400);
        }
        Rows::update('payments', ['id' => $paymentId], ['transaction_id' => $r['transaction_id'], 'gateway_response' => $r['raw']]);

        return $this->json(['success' => true, 'payment_url' => $r['url'], 'payment_id' => $paymentId]);
    }

    /** The customer is back from the provider: verify with the provider, then show the right page. */
    private function back(string $provider, string $paymentId, string $result, Request $request): Response
    {
        $payment = Str::isUuid($paymentId) ? DB::table('payments')->where('id', $paymentId)->where('method', $provider)->first() : null;
        if (! $payment) {
            return redirect($this->origin().'/payment-cancel?reason=unknown', 303);
        }
        $state = $this->settle($payment, $request->all(), $result);
        $q = http_build_query(['order_id' => $payment->order_id, 'provider' => $provider]);

        return $state === 'paid'
            ? redirect($this->origin().'/payment-success?'.$q, 303)
            : redirect($this->origin().'/payment-cancel?'.$q.'&reason='.($result === 'cancel' ? 'cancel' : 'failed'), 303);
    }

    private function ipn(string $provider, ?string $paymentId, Request $request): Response
    {
        $hint = $request->all() + (json_decode($request->getContent(), true) ?: []);
        $payment = null;
        if ($paymentId && Str::isUuid($paymentId)) {
            $payment = DB::table('payments')->where('id', $paymentId)->where('method', $provider)->first();
        } else {
            foreach (['invoice_number', 'tran_id', 'merchantTransactionId', 'MerchantTransactionId', 'merchant_transaction_id', 'invoice_id'] as $k) {
                if (is_string($hint[$k] ?? null) && $hint[$k] !== '') {
                    $payment = DB::table('payments')->where('method', $provider)->where('transaction_id', $hint[$k])->first();
                    if ($payment) {
                        break;
                    }
                }
            }
        }
        if ($payment) {
            $this->settle($payment, $hint, 'ipn');
        }

        return $this->json(['success' => true]); // always 200: the provider must not retry forever, and must learn nothing
    }

    /** @return 'paid'|'failed'|'pending'|'mismatch' */
    private function settle(object $payment, array $hint, string $result): string
    {
        if ($payment->status === 'completed') {
            return 'paid';
        }
        $gateway = Gateways::make((string) $payment->method);
        if (! $gateway || ! $payment->transaction_id) {
            return 'failed';
        }
        try {
            $v = $gateway->verify((string) $payment->transaction_id, $hint);
        } catch (\Throwable $e) {
            Log::error('PAYMENT_GATEWAY_VERIFY', ['provider' => $payment->method, 'error' => $e->getMessage()]);

            return 'pending';
        }
        if (! $v['paid']) {
            if ($payment->status === 'pending' && ($v['failed'] || in_array($result, ['fail', 'cancel'], true))) {
                Rows::update('payments', ['id' => $payment->id, 'status' => 'pending'], ['status' => $result === 'cancel' ? 'cancelled' : 'failed', 'gateway_response' => $v['raw']]);
            }

            return $v['failed'] || in_array($result, ['fail', 'cancel'], true) ? 'failed' : 'pending';
        }
        // PayStation takes whole taka, so a tiny rounding difference is fine; anything less than the order amount is not.
        if ($v['amount'] !== null && $v['amount'] + 1.0 < (float) $payment->amount) {
            Rows::update('payments', ['id' => $payment->id, 'status' => 'pending'], ['status' => 'mismatch', 'gateway_response' => $v['raw']]);
            Log::error('PAYMENT_GATEWAY_AMOUNT_MISMATCH', ['payment' => $payment->id]);

            return 'mismatch';
        }
        DB::transaction(function () use ($payment, $v) {
            $p = DB::table('payments')->where('id', $payment->id)->lockForUpdate()->first(['status']);
            if (! $p || $p->status === 'completed') {
                return;
            }
            Rows::update('payments', ['id' => $payment->id], ['status' => 'completed', 'gateway_response' => $v['raw']]);
            $o = DB::table('orders')->where('id', $payment->order_id)->lockForUpdate()->first(['id', 'status', 'requires_advance_payment', 'advance_payment_status', 'payment_status']);
            if (! $o) {
                return;
            }
            $ref = (string) ($v['reference'] ?: $payment->transaction_id);
            if ((int) $o->requires_advance_payment && $o->advance_payment_status !== 'paid') {
                $changes = ['advance_payment_status' => 'paid', 'payment_transaction_id' => $ref, 'advance_payment_method' => $payment->method];
                if ($o->status === 'pending') {
                    $changes['status'] = 'confirmed';
                }
                Rows::update('orders', ['id' => $o->id], $changes);
            } elseif ($o->payment_status !== 'paid') {
                Rows::update('orders', ['id' => $o->id], ['payment_status' => 'paid', 'payment_transaction_id' => $ref, 'advance_payment_method' => $payment->method]);
            }
        });

        return 'paid';
    }

    private function status(array $b): Response
    {
        $orderId = $b['order_id'] ?? null;
        if (! is_string($orderId) || ! Str::isUuid($orderId)) {
            return $this->json(['success' => false, 'message' => 'Order required'], 400);
        }
        $payment = DB::table('payments')->where('order_id', $orderId)->whereIn('method', array_keys(Gateways::PROVIDERS))->orderByDesc('created_at')->first();
        if (! $payment) {
            return $this->json(['success' => true, 'paid' => false, 'status' => 'none']);
        }
        $state = $payment->status === 'pending' ? $this->settle($payment, [], 'status') : ($payment->status === 'completed' ? 'paid' : $payment->status);
        $order = DB::table('orders')->where('id', $orderId)->first(['order_number']);

        return $this->json(['success' => true, 'paid' => $state === 'paid', 'status' => $state, 'provider' => $payment->method,
            'amount' => (float) $payment->amount, 'order_number' => $order->order_number ?? null]);
    }

    private function test(array $b, Request $request): Response
    {
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        $gateway = Gateways::make((string) ($b['provider'] ?? ''));
        if (! $gateway) {
            return $this->json(['success' => false, 'message' => 'Unknown provider'], 400);
        }
        if (! $gateway->configured()) {
            return $this->json(['success' => true, 'ok' => false, 'message' => 'Fill in and save every field first.']);
        }
        try {
            $r = $gateway->test();
        } catch (\Throwable $e) {
            $r = ['ok' => false, 'message' => 'Could not reach '.$gateway->label().'.'];
        }

        return $this->json(['success' => true] + $r);
    }
}
