<?php

namespace App\Support\Courier\Drivers;

use App\Support\Courier\CourierApi;

/** Steadfast (Packzy) v1: Api-Key + Secret-Key headers. */
final class Steadfast extends Driver
{
    public function name(): string
    {
        return 'Steadfast';
    }

    public function missing(): array
    {
        return self::need(['API Key' => $this->key, 'Secret Key' => $this->secret]);
    }

    public function create(array $p): array
    {
        return CourierApi::createSteadfast(['api_key' => $this->key, 'api_secret' => $this->secret], $p);
    }

    public function statusRequest(array $order): ?array
    {
        $url = ! empty($order['tracking_code'])
            ? CourierApi::STEADFAST.'/status_by_trackingcode/'.rawurlencode($order['tracking_code'])
            : CourierApi::STEADFAST.'/status_by_cid/'.rawurlencode($order['consignment_id']);

        return ['method' => 'GET', 'url' => $url, 'headers' => $this->headers()];
    }

    public function parseStatus(mixed $json): ?string
    {
        return is_array($json) && is_string($json['delivery_status'] ?? null) ? $json['delivery_status'] : null;
    }

    public function test(): array
    {
        $this->ready();
        $this->ok($this->http()->withHeaders($this->headers())->get(CourierApi::STEADFAST.'/get_balance'), 'connection test');

        return [];
    }

    public function parseWebhook(array $b): array
    {
        return self::event($b['consignment_id'] ?? ($b['cn_id'] ?? null), $b['tracking_code'] ?? null, $b['invoice'] ?? null,
            $b['status'] ?? ($b['delivery_status'] ?? null), $b['delivery_charge'] ?? null, $b['cod_amount'] ?? null);
    }

    private function headers(): array
    {
        return ['Api-Key' => $this->key, 'Secret-Key' => $this->secret];
    }
}
