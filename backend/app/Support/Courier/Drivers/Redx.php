<?php

namespace App\Support\Courier\Drivers;

use Illuminate\Support\Facades\Cache;

/** RedX OpenAPI v1.0.0-beta: one access token in the API-ACCESS-TOKEN header. */
final class Redx extends Driver
{
    public const BASE = 'https://openapi.redx.com.bd/v1.0.0-beta';

    public function name(): string
    {
        return 'RedX';
    }

    public function missing(): array
    {
        return self::need(['API Access Token' => $this->key]);
    }

    public function create(array $p): array
    {
        $this->ready();
        $areaId = self::loc($p, 'area_id');
        $area = self::loc($p, 'area_name');
        if ($areaId === '' || $area === '') {
            throw new \RuntimeException('RedX-এর জন্য ডেলিভারি এরিয়া বাছাই করতে হবে।');
        }
        $amount = (int) round((float) $p['amount_to_collect']);
        $body = [
            'customer_name' => $p['recipient_name'],
            'customer_phone' => $this->phone($p),
            'delivery_area' => $area,
            'delivery_area_id' => (int) $areaId,
            'customer_address' => $p['recipient_address'],
            'merchant_invoice_id' => $p['order_id'],
            'cash_collection_amount' => (string) $amount,
            'parcel_weight' => (string) max(1, (int) round(((float) ($p['item_weight'] ?? 0.5)) * 1000)),
            'instruction' => (string) ($p['special_instruction'] ?? ''),
            'value' => (string) $amount,
            'parcel_details_json' => [['name' => $p['description'], 'category' => 'General', 'value' => $amount]],
        ];
        $store = self::loc($p, 'store_id') ?: $this->setting('store_id');
        if ($store !== '') {
            $body['pickup_store_id'] = (int) $store;
        }
        $id = self::str($this->ok($this->authed()->asJson()->post(self::BASE.'/parcel', $body), 'order creation')['tracking_id'] ?? null);
        if ($id === '') {
            throw new \RuntimeException('RedX order creation failed: no tracking id in the answer. RedX panel দেখে নিন।');
        }

        return ['consignment_id' => $id, 'tracking_code' => $id];
    }

    public function statusRequest(array $order): ?array
    {
        return ['method' => 'GET', 'url' => self::BASE.'/parcel/info/'.rawurlencode($order['consignment_id']), 'headers' => $this->headers()];
    }

    public function parseStatus(mixed $json): ?string
    {
        return is_array($json) && is_array($json['parcel'] ?? null) ? (self::str($json['parcel']['status'] ?? null) ?: null) : null;
    }

    public function stores(): array
    {
        $this->ready();

        return self::options($this->ok($this->authed()->get(self::BASE.'/pickup/stores'), 'store list')['pickup_stores'] ?? [], 'id', 'name');
    }

    public function locations(string $level, array $p): array
    {
        if ($level !== 'area') {
            return [];
        }
        $this->ready();

        return Cache::remember('redx-areas:'.hash('sha256', $this->key), now()->addDay(),
            fn () => self::options($this->ok($this->authed()->get(self::BASE.'/areas'), 'area list')['areas'] ?? [], 'id', 'name'));
    }

    public function parseWebhook(array $b): array
    {
        $status = self::str($b['status'] ?? null);
        // A delivered message for a partial-delivery parcel means only part was kept.
        if ($status === 'delivered' && ($b['delivery_type'] ?? null) === 'partial-delivery') {
            $status = 'partial-delivery';
        }

        return self::event($b['tracking_number'] ?? ($b['tracking_id'] ?? null), $b['tracking_number'] ?? null,
            $b['invoice_number'] ?? null, $status);
    }

    private function headers(): array
    {
        return ['API-ACCESS-TOKEN' => 'Bearer '.$this->key, 'Accept' => 'application/json'];
    }

    private function authed()
    {
        return $this->http()->withHeaders($this->headers());
    }
}
