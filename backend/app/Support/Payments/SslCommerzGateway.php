<?php

namespace App\Support\Payments;

use Illuminate\Support\Facades\Http;

/** SSLCOMMERZ API v4: session (hosted checkout) + order validation API. https://developer.sslcommerz.com/doc/v4/ */
final class SslCommerzGateway implements Gateway
{
    public const ID = 'sslcommerz';

    public function __construct(private array $s)
    {
    }

    public function label(): string
    {
        return 'SSLCOMMERZ';
    }

    public function configured(): bool
    {
        return Gateways::str($this->s, 'store_id') !== '' && Gateways::str($this->s, 'store_password') !== '';
    }

    private function base(): string
    {
        return ! empty($this->s['sandbox']) ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com';
    }

    private function auth(): array
    {
        return ['store_id' => Gateways::str($this->s, 'store_id'), 'store_passwd' => Gateways::str($this->s, 'store_password')];
    }

    public function create(array $p): array
    {
        $tran = 'ZB'.substr(str_replace('-', '', $p['payment_id']), 0, 20);
        $c = $p['customer'];
        $res = Http::asForm()->timeout(25)->post($this->base().'/gwprocess/v4/api.php', $this->auth() + [
            'total_amount' => number_format($p['amount'], 2, '.', ''), 'currency' => 'BDT', 'tran_id' => $tran,
            'success_url' => $p['success_url'], 'fail_url' => $p['fail_url'], 'cancel_url' => $p['cancel_url'], 'ipn_url' => $p['ipn_url'],
            'cus_name' => $c['name'], 'cus_email' => $c['email'], 'cus_add1' => $c['address'], 'cus_city' => 'Dhaka', 'cus_postcode' => '1000',
            'cus_country' => 'Bangladesh', 'cus_phone' => $c['phone'], 'shipping_method' => 'NO', 'num_of_item' => 1,
            'product_name' => 'Order '.$p['order_number'], 'product_category' => 'General', 'product_profile' => 'general',
            'value_a' => $p['payment_id'],
        ]);
        $j = $res->json();
        if (! is_array($j) || ($j['status'] ?? '') !== 'SUCCESS' || empty($j['GatewayPageURL'])) {
            throw new GatewayError('SSLCOMMERZ: '.(is_array($j) ? ($j['failedreason'] ?? 'could not start the payment') : 'no answer'));
        }

        return ['url' => $j['GatewayPageURL'], 'transaction_id' => $tran, 'raw' => ['sessionkey' => $j['sessionkey'] ?? null]];
    }

    public function verify(string $transactionId, array $hint = []): array
    {
        $valId = is_string($hint['val_id'] ?? null) ? $hint['val_id'] : null;
        $row = null;
        if ($valId) {
            $j = Http::timeout(20)->get($this->base().'/validator/api/validationserverAPI.php', $this->auth() + ['val_id' => $valId, 'format' => 'json'])->json();
            if (is_array($j) && ($j['tran_id'] ?? null) === $transactionId) {
                $row = $j;
            }
        }
        if (! $row) { // IPN without val_id, or a browser that lost it: ask by our own transaction id
            $j = Http::timeout(20)->get($this->base().'/validator/api/merchantTransIDvalidationAPI.php', $this->auth() + ['tran_id' => $transactionId, 'format' => 'json'])->json();
            foreach (is_array($j) ? ($j['element'] ?? []) : [] as $e) {
                if (in_array($e['status'] ?? '', ['VALID', 'VALIDATED'], true)) {
                    $row = $e;
                    break;
                }
                $row ??= $e;
            }
        }
        $status = (string) ($row['status'] ?? '');
        $paid = in_array($status, ['VALID', 'VALIDATED'], true);

        return ['paid' => $paid, 'failed' => in_array($status, ['FAILED', 'CANCELLED', 'EXPIRED', 'UNATTEMPTED'], true),
            'amount' => isset($row['amount']) ? (float) $row['amount'] : null, 'reference' => $row['bank_tran_id'] ?? ($row['val_id'] ?? null), 'raw' => $row ?? []];
    }

    public function test(): array
    {
        try {
            $this->create(['payment_id' => (string) \Illuminate\Support\Str::uuid(), 'amount' => 10, 'order_number' => 'TEST', 'success_url' => url('/'), 'fail_url' => url('/'),
                'cancel_url' => url('/'), 'ipn_url' => url('/'), 'customer' => ['name' => 'Test', 'email' => 'test@example.com', 'address' => 'Test address', 'phone' => '01700000000']]);

            return ['ok' => true, 'message' => 'SSLCOMMERZ accepted the store ID and password.'];
        } catch (GatewayError $e) {
            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }
}
