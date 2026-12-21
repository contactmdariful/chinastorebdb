<?php

namespace App\Support\Payments;

use Illuminate\Support\Facades\Http;

/** UddoktaPay checkout-v2 + verify-payment (same API as the older uddoktapay function). */
final class UddoktaPayGateway implements Gateway
{
    public const ID = 'uddoktapay';

    public function __construct(private array $s)
    {
    }

    public function label(): string
    {
        return 'UddoktaPay';
    }

    public function configured(): bool
    {
        return Gateways::str($this->s, 'api_key') !== '';
    }

    private function api(): string
    {
        $url = rtrim(Gateways::str($this->s, 'api_url'), '/');
        if ($url === '') {
            $url = ! empty($this->s['sandbox']) ? 'https://sandbox.uddoktapay.com/api' : 'https://pay.uddoktapay.com/api';
        }

        return str_ends_with($url, '/api') ? $url : $url.'/api';
    }

    private function http()
    {
        return Http::withHeaders(['RT-UDDOKTAPAY-API-KEY' => Gateways::str($this->s, 'api_key'), 'Accept' => 'application/json'])->asJson()->timeout(25);
    }

    public function create(array $p): array
    {
        $c = $p['customer'];
        $j = $this->http()->post($this->api().'/checkout-v2', [
            'full_name' => $c['name'], 'email' => $c['email'], 'amount' => number_format($p['amount'], 2, '.', ''),
            'metadata' => ['order_id' => $p['order_id'], 'payment_id' => $p['payment_id']], 'redirect_url' => $p['success_url'], 'return_type' => 'GET',
            'cancel_url' => $p['cancel_url'], 'webhook_url' => $p['ipn_url'],
        ])->json();
        if (! is_array($j) || empty($j['status']) || empty($j['payment_url'])) {
            throw new GatewayError('UddoktaPay: '.(is_array($j) ? ($j['message'] ?? 'could not start the payment') : 'no answer'));
        }
        $invoice = (string) ($j['invoice_id'] ?? '');
        if ($invoice === '') {
            $parts = explode('/', rtrim((string) parse_url($j['payment_url'], PHP_URL_PATH), '/'));
            $invoice = (string) end($parts);
        }

        return ['url' => $j['payment_url'], 'transaction_id' => $invoice, 'raw' => []];
    }

    public function verify(string $transactionId, array $hint = []): array
    {
        $j = $this->http()->post($this->api().'/verify-payment', ['invoice_id' => $transactionId])->json();
        $j = is_array($j) ? $j : [];
        $status = strtoupper((string) ($j['status'] ?? ''));

        return ['paid' => $status === 'COMPLETED', 'failed' => $status === 'ERROR',
            'amount' => isset($j['amount']) ? (float) $j['amount'] : null, 'reference' => $j['transaction_id'] ?? null, 'raw' => $j];
    }

    public function test(): array
    {
        $j = $this->http()->post($this->api().'/verify-payment', ['invoice_id' => 'connection-test'])->json();
        // A wrong key is refused outright; a right key only says the invoice does not exist.
        $msg = is_array($j) ? strtolower((string) ($j['message'] ?? '')) : '';
        $bad = str_contains($msg, 'api key') || str_contains($msg, 'unauthorized') || str_contains($msg, 'invalid');

        return $j === null ? ['ok' => false, 'message' => 'UddoktaPay did not answer (check the API address).']
            : ($bad && str_contains($msg, 'key') ? ['ok' => false, 'message' => 'UddoktaPay refused the API key.'] : ['ok' => true, 'message' => 'UddoktaPay is reachable and did not refuse the API key.']);
    }
}
