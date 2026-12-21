<?php

namespace App\Support\Payments;

use Illuminate\Support\Facades\Http;

/**
 * EPS (Easy Payment System): GetToken -> InitializeEPS -> CheckMerchantTransactionStatus.
 * Every call carries x-hash = base64(HMAC-SHA512(value, hash key)); the value is the user name for GetToken and the
 * merchant transaction id for the other two. Endpoints follow EPS's integration guide as used by its public SDKs.
 */
final class EpsGateway implements Gateway
{
    public const ID = 'eps';

    public function __construct(private array $s)
    {
    }

    public function label(): string
    {
        return 'EPS';
    }

    public function configured(): bool
    {
        foreach (['merchant_id', 'store_id', 'username', 'password', 'hash_key'] as $k) {
            if (Gateways::str($this->s, $k) === '') {
                return false;
            }
        }

        return true;
    }

    private function base(): string
    {
        return ! empty($this->s['sandbox']) ? 'https://sandboxpgapi.eps.com.bd/v1' : 'https://pgapi.eps.com.bd/v1';
    }

    private function hash(string $value): string
    {
        return base64_encode(hash_hmac('sha512', $value, Gateways::str($this->s, 'hash_key'), true));
    }

    private function token(): string
    {
        $user = Gateways::str($this->s, 'username');
        $j = Http::acceptJson()->withHeaders(['x-hash' => $this->hash($user)])->timeout(20)
            ->post($this->base().'/Auth/GetToken', ['userName' => $user, 'password' => Gateways::str($this->s, 'password')])->json();
        if (! is_array($j) || empty($j['token'])) {
            throw new GatewayError('EPS: '.(is_array($j) ? ($j['errorMessage'] ?? $j['ErrorMessage'] ?? 'login failed (check user name, password and hash key)') : 'no answer'));
        }

        return $j['token'];
    }

    public function create(array $p): array
    {
        $token = $this->token();
        $tran = date('ymdHis').random_int(1000, 9999); // EPS wants a unique id of at least 10 digits
        $c = $p['customer'];
        $amount = round($p['amount'], 2);
        $j = Http::acceptJson()->withHeaders(['x-hash' => $this->hash($tran), 'Authorization' => 'Bearer '.$token])->timeout(25)
            ->post($this->base().'/EPSEngine/InitializeEPS', [
                'merchantId' => Gateways::str($this->s, 'merchant_id'), 'storeId' => Gateways::str($this->s, 'store_id'),
                'CustomerOrderId' => $p['order_number'], 'merchantTransactionId' => $tran, 'transactionTypeId' => 1, 'totalAmount' => $amount,
                'successUrl' => $p['success_url'], 'failUrl' => $p['fail_url'], 'cancelUrl' => $p['cancel_url'],
                'customerName' => $c['name'], 'customerEmail' => $c['email'], 'CustomerAddress' => $c['address'], 'CustomerAddress2' => '',
                'CustomerCity' => 'Dhaka', 'CustomerState' => 'Dhaka', 'CustomerPostcode' => '1000', 'CustomerCountry' => 'BD', 'CustomerPhone' => $c['phone'],
                'ShipmentName' => $c['name'], 'ShipmentAddress' => $c['address'], 'ShipmentCity' => 'Dhaka', 'ShipmentCountry' => 'BD',
                'productName' => 'Order '.$p['order_number'], 'productProfile' => 'general', 'productCategory' => 'general',
                'ipAddress' => request()->ip(), 'version' => '1', 'financialEntityId' => 0, 'transitionStatusId' => 0, 'ShippingMethod' => 'NO', 'NoOfItem' => '1',
                'ProductList' => [['ProductName' => 'Order '.$p['order_number'], 'NoOfItem' => '1', 'ProductProfile' => 'general', 'ProductCategory' => 'general', 'ProductPrice' => (string) $amount]],
            ])->json();
        if (! is_array($j) || empty($j['RedirectURL']) || ! empty($j['ErrorMessage'])) {
            throw new GatewayError('EPS: '.(is_array($j) ? ($j['ErrorMessage'] ?? 'could not start the payment') : 'no answer'));
        }

        return ['url' => $j['RedirectURL'], 'transaction_id' => $tran, 'raw' => ['eps_transaction_id' => $j['TransactionId'] ?? null]];
    }

    public function verify(string $transactionId, array $hint = []): array
    {
        $token = $this->token();
        $j = Http::acceptJson()->withHeaders(['x-hash' => $this->hash($transactionId), 'Authorization' => 'Bearer '.$token])->timeout(20)
            ->get($this->base().'/EPSEngine/CheckMerchantTransactionStatus', ['merchantTransactionId' => $transactionId])->json();
        $j = is_array($j) ? $j : [];
        $status = strtolower((string) ($j['Status'] ?? ''));

        return ['paid' => $status === 'success', 'failed' => in_array($status, ['failed', 'cancelled', 'canceled'], true),
            'amount' => isset($j['TotalAmount']) ? (float) $j['TotalAmount'] : null, 'reference' => $j['EPSTransactionId'] ?? ($j['TransactionId'] ?? null), 'raw' => $j];
    }

    public function test(): array
    {
        try {
            $this->token();

            return ['ok' => true, 'message' => 'EPS accepted the user name, password and hash key.'];
        } catch (GatewayError $e) {
            return ['ok' => false, 'message' => $e->getMessage()];
        }
    }
}
