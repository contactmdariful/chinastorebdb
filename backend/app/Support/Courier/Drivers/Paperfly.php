<?php

namespace App\Support\Courier\Drivers;

/**
 * Paperfly: merchant username + password (Basic auth) and the "paperflykey" header Paperfly gives.
 * Parcels are looked up by our own order reference.
 */
final class Paperfly extends Driver
{
    public const BASE = 'https://api.paperfly.com.bd';

    public function name(): string
    {
        return 'Paperfly';
    }

    public function missing(): array
    {
        return self::need(['Username' => $this->key, 'Password' => $this->secret,
            'Paperfly Key' => $this->setting('paperfly_key'), 'Store name' => $this->setting('store_name')]);
    }

    public function create(array $p): array
    {
        $this->ready();
        $r = $this->authed()->asJson()->post(self::BASE.'/merchant/api/service/new_order_v2.php', [
            'merchantOrderReference' => $p['order_id'],
            'storeName' => $this->setting('store_name'),
            'productBrief' => mb_substr((string) $p['description'], 0, 200),
            'packagePrice' => (string) (int) round((float) $p['amount_to_collect']),
            'max_weight' => (string) max(0.5, (float) ($p['item_weight'] ?? 0.5)),
            'customerName' => $p['recipient_name'],
            'customerAddress' => $p['recipient_address'],
            'customerPhone' => $this->phone($p),
        ]);
        $data = $this->ok($r, 'order creation');
        $id = self::str($data['success']['tracking_number'] ?? null);
        if ($id === '') {
            throw new \RuntimeException('Paperfly order creation failed: '.$this->reason($r, $data));
        }

        return ['consignment_id' => $id, 'tracking_code' => self::str($data['success']['tracking_barcode'] ?? null) ?: $id];
    }

    public function statusRequest(array $order): ?array
    {
        return ['method' => 'POST', 'url' => self::BASE.'/API-Order-Tracking', 'headers' => $this->headers(),
            'json' => ['ReferenceNumber' => $order['id']]];
    }

    /** Paperfly answers with Y flags per milestone; the furthest one is the status. */
    public function parseStatus(mixed $json): ?string
    {
        $t = is_array($json) ? ($json['success']['trackingStatus'][0] ?? null) : null;
        if (! is_array($t)) {
            return null;
        }
        foreach (['Returned' => 'return', 'Partial' => 'partial', 'Delivered' => 'delivered', 'PickedForDelivery' => 'assigned_for_delivery',
            'ReceivedAtPoint' => 'in_transit', 'inTransit' => 'in_transit', 'Pick' => 'picked'] as $flag => $status) {
            if (self::str($t[$flag] ?? null) !== '' && strtoupper(self::str($t[$flag])) !== 'N') {
                return $status;
            }
        }

        return 'pending';
    }

    public function parseWebhook(array $b): array
    {
        $d = is_array($b['data'] ?? null) ? $b['data'] : [];

        return self::event($d['order_number'] ?? null, $d['barcode'] ?? null, $d['merchant_order_reference'] ?? null, $b['event'] ?? null);
    }

    private function headers(): array
    {
        return ['Authorization' => 'Basic '.base64_encode($this->key.':'.$this->secret), 'paperflykey' => $this->setting('paperfly_key'), 'Accept' => 'application/json'];
    }

    private function authed()
    {
        return $this->http()->withHeaders($this->headers());
    }
}
