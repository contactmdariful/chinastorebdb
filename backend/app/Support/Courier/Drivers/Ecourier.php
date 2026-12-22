<?php

namespace App\Support\Courier\Drivers;

/** eCourier v5: API-KEY, API-SECRET and USER-ID headers; every endpoint is a POST. No webhooks: status is polled. */
final class Ecourier extends Driver
{
    public const BASE = 'https://backoffice.ecourier.com.bd/api';

    public function name(): string
    {
        return 'eCourier';
    }

    public function missing(): array
    {
        return self::need(['API Key' => $this->key, 'API Secret' => $this->secret, 'User ID' => $this->setting('user_id')]);
    }

    public function create(array $p): array
    {
        $this->ready();
        $need = ['city' => 'City', 'thana' => 'Thana', 'postcode' => 'Post code', 'area' => 'Area', 'package_code' => 'Package'];
        foreach ($need as $k => $label) {
            if (self::loc($p, $k) === '') {
                throw new \RuntimeException("eCourier-এর জন্য $label বাছাই করতে হবে।");
            }
        }
        $amount = (int) round((float) $p['amount_to_collect']);
        $data = $this->post('/order-place', [
            'recipient_name' => $p['recipient_name'],
            'recipient_mobile' => $this->phone($p),
            'recipient_city' => self::loc($p, 'city'),
            'recipient_thana' => self::loc($p, 'thana'),
            'recipient_area' => self::loc($p, 'area'),
            'recipient_zip' => self::loc($p, 'postcode'),
            'recipient_address' => $p['recipient_address'],
            'package_code' => self::loc($p, 'package_code'),
            'product_price' => $amount,
            // eCourier refuses a zero amount on cash-on-delivery parcels.
            'payment_method' => $amount > 0 ? 'COD' : 'MPAY',
            'product_id' => mb_substr((string) ($p['order_number'] ?: $p['order_id']), 0, 20),
            'number_of_item' => max(1, (int) ($p['quantity'] ?? 1)),
            'comments' => mb_substr((string) ($p['special_instruction'] ?? ''), 0, 255),
        ], 'order creation');
        $id = self::str($data['ID'] ?? null);
        if ($id === '') {
            throw new \RuntimeException('eCourier order creation failed: '.mb_substr(implode('; ', array_filter((array) ($data['errors'] ?? []), 'is_string')) ?: 'no tracking id', 0, 300));
        }

        return ['consignment_id' => $id, 'tracking_code' => $id];
    }

    public function statusRequest(array $order): ?array
    {
        return ['method' => 'POST', 'url' => self::BASE.'/track', 'headers' => $this->headers(), 'json' => ['ecr' => $order['consignment_id']]];
    }

    /** status = [[label, text, time], …]; the latest time wins. */
    public function parseStatus(mixed $json): ?string
    {
        $list = is_array($json) ? ($json['query_data'][0]['status'] ?? null) : null;
        $label = null;
        $at = '';
        foreach (is_array($list) ? $list : [] as $s) {
            if (is_array($s) && self::str($s[0] ?? null) !== '' && ($label === null || self::str($s[2] ?? null) > $at)) {
                $label = self::str($s[0]);
                $at = self::str($s[2] ?? null);
            }
        }

        return $label;
    }

    public function test(): array
    {
        $this->ready();
        $this->post('/packages', [], 'connection test');

        return [];
    }

    public function locations(string $level, array $p): array
    {
        $this->ready();
        $city = $p['city'] ?? '';
        $thana = $p['thana'] ?? '';

        if ($level === 'package_code') {
            return self::options($this->post('/packages', [], 'package list'), 'package_code', 'package_name');
        }
        if ($level === 'city') {
            return self::options($this->post('/city-list', [], 'city list'), 'value', 'name');
        }
        [$path, $body] = match (true) {
            $level === 'thana' && $city !== '' => ['/thana-list', ['city' => $city]],
            $level === 'postcode' && $city !== '' && $thana !== '' => ['/postcode-list', ['city' => $city, 'thana' => $thana]],
            $level === 'area' && ($p['postcode'] ?? '') !== '' => ['/area-list', ['postcode' => $p['postcode']]],
            default => [null, null],
        };

        return $path === null ? [] : self::options($this->post($path, $body, 'location list')['message'] ?? [], 'value', 'name');
    }

    private function post(string $path, array $body, string $doing): array
    {
        return $this->ok($this->http()->withHeaders($this->headers())->asJson()->post(self::BASE.$path, $body ?: (object) []), $doing);
    }

    private function headers(): array
    {
        return ['API-KEY' => $this->key, 'API-SECRET' => $this->secret, 'USER-ID' => $this->setting('user_id'), 'Accept' => 'application/json'];
    }
}
