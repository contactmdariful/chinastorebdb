<?php

namespace App\Support\Courier\Drivers;

use Illuminate\Support\Facades\Cache;

/**
 * Pathao Courier Merchant API (Aladdin v1). Login is the OAuth password grant: Client ID, Client Secret,
 * merchant email and password. Booking needs a store id; city/zone/area may be left to Pathao.
 */
final class Pathao extends Driver
{
    public const BASE = 'https://api-hermes.pathao.com';

    public function name(): string
    {
        return 'Pathao';
    }

    public function missing(): array
    {
        return self::need(['Client ID' => $this->key, 'Client Secret' => $this->secret,
            'Merchant email' => $this->setting('username'), 'Merchant password' => $this->setting('password')]);
    }

    /** Access token, kept for four days (Pathao's lasts five) so bookings and polling do not log in each time. */
    public function token(): string
    {
        $this->ready();
        $cacheKey = 'pathao-token:'.hash('sha256', implode("\n", [$this->key, $this->secret, $this->setting('username'), $this->setting('password')]));
        $cached = Cache::get($cacheKey);
        if (is_string($cached) && $cached !== '') {
            return $cached;
        }
        $r = $this->http()->asJson()->post(self::BASE.'/aladdin/api/v1/issue-token', [
            'client_id' => $this->key, 'client_secret' => $this->secret, 'grant_type' => 'password',
            'username' => $this->setting('username'), 'password' => $this->setting('password'),
        ]);
        $token = self::str($this->ok($r, 'login')['access_token'] ?? null);
        if ($token === '') {
            throw new \RuntimeException('Pathao login failed: no access token');
        }
        Cache::put($cacheKey, $token, now()->addDays(4));

        return $token;
    }

    public function create(array $p): array
    {
        $this->ready();
        $store = self::loc($p, 'store_id') ?: $this->setting('store_id');
        if ($store === '') {
            throw new \RuntimeException('Pathao store সিলেক্ট করা নেই। Settings → Couriers → Pathao থেকে store বাছাই করে সেভ করুন।');
        }
        $body = [
            'store_id' => (int) $store,
            'merchant_order_id' => $p['order_id'],
            'recipient_name' => $p['recipient_name'],
            'recipient_phone' => $this->phone($p),
            'recipient_address' => $p['recipient_address'],
            'delivery_type' => 48,
            'item_type' => 2,
            'item_quantity' => max(1, (int) ($p['quantity'] ?? 1)),
            'item_weight' => min(10, max(0.5, (float) ($p['item_weight'] ?? 0.5))),
            'amount_to_collect' => (int) round((float) $p['amount_to_collect']),
            'item_description' => $p['description'],
            'special_instruction' => (string) ($p['special_instruction'] ?? ''),
        ];
        // Pathao refuses a city without its zone; with neither it reads the place from the address.
        $placed = self::loc($p, 'city_id') !== '' && self::loc($p, 'zone_id') !== '';
        foreach (['recipient_city' => 'city_id', 'recipient_zone' => 'zone_id', 'recipient_area' => 'area_id'] as $field => $k) {
            if ($placed && self::loc($p, $k) !== '') {
                $body[$field] = (int) self::loc($p, $k);
            }
        }
        $data = $this->ok($this->authed()->asJson()->post(self::BASE.'/aladdin/api/v1/orders', $body), 'order creation')['data'] ?? [];
        $id = self::str($data['consignment_id'] ?? null);
        if ($id === '') {
            throw new \RuntimeException('Pathao order creation failed: no consignment id in the answer. Pathao panel দেখে নিন।');
        }

        return ['consignment_id' => $id, 'tracking_code' => $id, 'delivery_fee' => self::money($data['delivery_fee'] ?? null)];
    }

    public function statusRequest(array $order): ?array
    {
        try {
            $token = $this->token();
        } catch (\Throwable) {
            return null;
        }

        return ['method' => 'GET', 'url' => self::BASE.'/aladdin/api/v1/orders/'.rawurlencode($order['consignment_id']).'/info',
            'headers' => ['Authorization' => "Bearer $token", 'Accept' => 'application/json']];
    }

    public function parseStatus(mixed $json): ?string
    {
        $d = is_array($json) && is_array($json['data'] ?? null) ? $json['data'] : [];

        return self::str(($d['order_status_slug'] ?? '') ?: ($d['order_status'] ?? '')) ?: null;
    }

    public function stores(): array
    {
        $rows = $this->ok($this->authed()->get(self::BASE.'/aladdin/api/v1/stores'), 'store list')['data']['data'] ?? [];
        $rows = array_values(array_filter(is_array($rows) ? $rows : [], fn ($s) => ($s['is_active'] ?? 1) != 0));

        return self::options($rows, 'store_id', 'store_name');
    }

    public function locations(string $level, array $p): array
    {
        [$path, $id, $name] = match (true) {
            $level === 'city' => ['/aladdin/api/v1/city-list', 'city_id', 'city_name'],
            $level === 'zone' && ctype_digit($p['city_id'] ?? '') => ["/aladdin/api/v1/cities/{$p['city_id']}/zone-list", 'zone_id', 'zone_name'],
            $level === 'area' && ctype_digit($p['zone_id'] ?? '') => ["/aladdin/api/v1/zones/{$p['zone_id']}/area-list", 'area_id', 'area_name'],
            default => [null, null, null],
        };

        return $path === null ? [] : self::options($this->ok($this->authed()->get(self::BASE.$path), 'location list')['data']['data'] ?? [], $id, $name);
    }

    /** Webhooks carry an event name ("order.delivered") instead of a status. */
    public function parseWebhook(array $b): array
    {
        return self::event($b['consignment_id'] ?? null, null, $b['merchant_order_id'] ?? null,
            $b['event'] ?? ($b['order_status_slug'] ?? ($b['order_status'] ?? ($b['status'] ?? null))),
            $b['delivery_fee'] ?? null, $b['collected_amount'] ?? null);
    }

    private function authed()
    {
        return $this->http()->withToken($this->token());
    }
}
