<?php

namespace App\Support\Payments;

use Illuminate\Support\Facades\Http;

/** PayStation API: initiate-payment (hosted checkout) + transaction-status. https://paystation.com.bd/documentation */
final class PayStationGateway implements Gateway
{
    public const ID = 'paystation';

    public function __construct(private array $s)
    {
    }

    public function label(): string
    {
        return 'PayStation';
    }

    public function configured(): bool
    {
        return Gateways::str($this->s, 'merchant_id') !== '' && Gateways::str($this->s, 'password') !== '';
    }

    private function base(): string
    {
        return ! empty($this->s['sandbox']) ? 'https://sandbox.paystation.com.bd' : 'https://api.paystation.com.bd';
    }

    public function create(array $p): array
    {
        $invoice = 'ZB'.substr(str_replace('-', '', $p['payment_id']), 0, 18);
        $c = $p['customer'];
        $j = Http::asForm()->acceptJson()->timeout(25)->post($this->base().'/initiate-payment', [
            'merchantId' => Gateways::str($this->s, 'merchant_id'), 'password' => Gateways::str($this->s, 'password'),
            'invoice_number' => $invoice, 'currency' => 'BDT', 'payment_amount' => (int) ceil($p['amount']), 'pay_with_charge' => 0,
            'reference' => $p['order_number'], 'cust_name' => $c['name'], 'cust_phone' => $c['phone'], 'cust_email' => $c['email'],
            'cust_address' => $c['address'], 'callback_url' => $p['success_url'], 'opt_a' => $p['payment_id'],
        ])->json();
        if (! is_array($j) || ($j['status'] ?? '') !== 'success' || empty($j['payment_url'])) {
            throw new GatewayError('PayStation: '.(is_array($j) ? ($j['message'] ?? 'could not start the payment') : 'no answer'));
        }

        return ['url' => $j['payment_url'], 'transaction_id' => $invoice, 'raw' => ['status_code' => $j['status_code'] ?? null]];
    }

    public function verify(string $transactionId, array $hint = []): array
    {
        $j = Http::asForm()->acceptJson()->timeout(20)->withHeaders(['merchantId' => Gateways::str($this->s, 'merchant_id')])
            ->post($this->base().'/transaction-status', ['invoice_number' => $transactionId])->json();
        $d = is_array($j) && is_array($j['data'] ?? null) ? $j['data'] : [];
        $status = strtolower((string) ($d['trx_status'] ?? ''));

        return ['paid' => $status === 'success', 'failed' => $status === 'failed',
            'amount' => isset($d['payment_amount']) ? (float) $d['payment_amount'] : (isset($d['trx_amount']) ? (float) $d['trx_amount'] : null),
            'reference' => $d['trx_id'] ?? null, 'raw' => $d];
    }

    public function test(): array
    {
        try {
            $this->create(['payment_id' => (string) \Illuminate\Support\Str::uuid(), 'amount' => 10, 'order_number' => 'TEST', 'success_url' => url('/'), 'fail_url' => url('/'),
                'cancel_url' => url('/'), 'ipn_url' => url('/'), 'customer' => ['name' => 'Test', 'email' => 'test@example.com', 'address' => 'Test address', 'phone' => '01700000000']]);

            return ['ok' => true, 'message' => 'PayStation accepted the merchant ID and password.'];
        } catch (GatewayError $e) {
            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }
}
