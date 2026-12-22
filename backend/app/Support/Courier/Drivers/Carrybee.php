<?php

namespace App\Support\Courier\Drivers;

/** Carrybee Developers API v2: Client-ID, Client-Secret and Client-Context headers; weight in grams. */
final class Carrybee extends Driver
{
    public const BASE = 'https://developers.carrybee.com';

    public function name(): string
    {
        return 'Carrybee';
    }

    public function missing(): array
    {
        return self::need(['Client ID' => $this->key, 'Client Secret' => $this->secret, 'Client Context' => $this->setting('client_context')]);
    }

    public function create(array $p): array
    {
        $this->ready();
        $store = self::loc($p, 'store_id') ?: $this->setting('store_id');
        if ($store === '') {
            throw new \RuntimeException('Carrybee store সিলেক্ট করা নেই। Settings → Couriers → Carrybee থেকে store বাছাই করে সেভ করুন।');
        }
        $body = [
            'store_id' => $store,
            'merchant_order_id' => $p['order_id'],
            'delivery_type' => 1,
            'product_type' => 1,
            'recipient_phone' => $this->phone($p),
            'recipient_name' => mb_substr((string) $p['recipient_name'], 0, 99),
            'recipient_address' => mb_substr((string) $p['recipient_address'], 0, 200),
            'item_weight' => min(25000, max(1, (int) round(((float) ($p['item_weight'] ?? 0.5)) * 1000))),
            'collectable_amount' => (int) round((float) $p['amount_to_collect']),
            'item_quantity' => min(200, max(1, (int) ($p['quantity'] ?? 1))),
            'product_description' => mb_substr((string) $p['description'], 0, 254),
            'special_instruction' => mb_substr((string) ($p['special_instruction'] ?? ''), 0, 254),
        ];
        // A city goes only with its zone; with neither Carrybee reads the place from the address.
        $placed = self::loc($p, 'city_id') !== '' && self::loc($p, 'zone_id') !== '';
        foreach (['city_id', 'zone_id', 'area_id'] as $k) {
            if ($placed && self::loc($p, $k) !== '') {
                $body[$k] = (int) self::loc($p, $k);
            }
        }
        $order = $this->ok($this->authed()->asJson()->post(self::BASE.'/api/v2/orders', $body), 'order creation')['data']['order'] ?? [];
        $id = self::str($order['consignment_id'] ?? null);
        if ($id === '') {
            throw new \RuntimeException('Carrybee order creation failed: no consignment id in the answer. Carrybee panel দেখে নিন।');
        }

        return ['consignment_id' => $id, 'tracking_code' => $id, 'delivery_fee' => self::money($order['delivery_fee'] ?? null)];
    }

    public function statusRequest(array $order): ?array
    {
        return ['method' => 'GET', 'url' => self::BASE.'/api/v2/orders/'.rawurlencode($order['consignment_id']).'/details', 'headers' => $this->headers()];
    }

    public function parseStatus(mixed $json): ?string
    {
        return is_array($json) && is_array($json['data'] ?? null) ? (self::str($json['data']['transfer_status'] ?? null) ?: null) : null;
    }

    public function stores(): array
    {
        $this->ready();
        $rows = $this->ok($this->authed()->get(self::BASE.'/api/v2/stores'), 'store list')['data']['stores'] ?? [];

        return self::options($rows, 'id', 'name');
    }

    public function locations(string $level, array $p): array
    {
        $city = $p['city_id'] ?? '';
        $zone = $p['zone_id'] ?? '';
        $path = match (true) {
            $level === 'city' => '/api/v2/cities',
            $level === 'zone' && ctype_digit($city) => "/api/v2/cities/$city/zones",
            $level === 'area' && ctype_digit($city) && ctype_digit($zone) => "/api/v2/cities/$city/zones/$zone/areas",
            default => null,
        };
        if ($path === null) {
            return [];
        }
        $this->ready();
        $data = $this->ok($this->authed()->get(self::BASE.$path), 'location list')['data'] ?? [];

        return self::options($data[['city' => 'cities', 'zone' => 'zones', 'area' => 'areas'][$level]] ?? [], 'id', 'name');
    }

    public function parseWebhook(array $b): array
    {
        return self::event($b['consignment_id'] ?? null, null, $b['merchant_order_id'] ?? null,
            $b['event'] ?? ($b['order_status'] ?? null), $b['delivery_fee'] ?? null, $b['collected_amount'] ?? null);
    }

    private function headers(): array
    {
        return ['Client-ID' => $this->key, 'Client-Secret' => $this->secret, 'Client-Context' => $this->setting('client_context'), 'Accept' => 'application/json'];
    }

    private function authed()
    {
        return $this->http()->withHeaders($this->headers());
    }
}
