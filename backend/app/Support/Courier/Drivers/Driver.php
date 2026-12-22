<?php

namespace App\Support\Courier\Drivers;

use App\Support\Courier\CourierApi;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response as HttpResponse;
use Illuminate\Support\Facades\Http;

/**
 * One courier company's API. Booking, status lookup, pickup stores, delivery locations and webhook
 * reading live in one class per courier; everything else (status rules, database) is shared.
 */
abstract class Driver
{
    public const CLASSES = [
        'steadfast' => Steadfast::class, 'pathao' => Pathao::class, 'redx' => Redx::class,
        'carrybee' => Carrybee::class, 'paperfly' => Paperfly::class, 'ecourier' => Ecourier::class,
    ];

    protected const TIMEOUT = 25;

    protected string $key;

    protected string $secret;

    /** @var array<string, mixed> */
    protected array $settings;

    public function __construct(object $row)
    {
        $this->key = trim((string) ($row->api_key ?? ''));
        $this->secret = trim((string) ($row->api_secret ?? ''));
        $s = $row->settings ?? null;
        $s = is_string($s) ? json_decode($s, true) : $s;
        $this->settings = is_array($s) ? $s : (is_object($s) ? (array) $s : []);
    }

    public static function for(string $code, object $row): ?self
    {
        $class = self::CLASSES[strtolower($code)] ?? null;

        return $class ? new $class($row) : null;
    }

    abstract public function name(): string;

    /** @return list<string> what is still missing before the API can be used */
    abstract public function missing(): array;

    /**
     * @param  array<string, mixed>  $p  order_id, order_number, recipient_*, amount_to_collect, quantity, description, special_instruction, location
     * @return array{consignment_id: string, tracking_code: string, delivery_fee?: ?float}
     */
    abstract public function create(array $p): array;

    /**
     * @param  array{id: string, order_number: ?string, consignment_id: string, tracking_code: ?string}  $order
     * @return ?array{method: string, url: string, headers: array<string, string>, json?: array<string, mixed>}
     */
    abstract public function statusRequest(array $order): ?array;

    /** The courier's own status word inside a status answer. */
    abstract public function parseStatus(mixed $json): ?string;

    /** @return list<array{id: string, name: string}> */
    public function stores(): array
    {
        return [];
    }

    /**
     * Places the courier delivers to, for the booking screen.
     *
     * @param  array<string, string>  $p  ids already chosen on the levels above
     * @return list<array{id: string, name: string}>
     */
    public function locations(string $level, array $p): array
    {
        return [];
    }

    /** Cheap authenticated call proving the saved credentials work. */
    public function test(): array
    {
        return $this->stores();
    }

    /**
     * @return array{consignment_id: string, tracking_code: string, reference: string, status: string, charge: ?float, cod: ?float}
     */
    public function parseWebhook(array $b): array
    {
        return self::event($b['consignment_id'] ?? null, $b['tracking_code'] ?? null, $b['merchant_order_id'] ?? null,
            $b['status'] ?? null, $b['delivery_fee'] ?? null, $b['collected_amount'] ?? null);
    }

    public function status(array $order): array
    {
        $this->ready();
        $req = $this->statusRequest($order);
        if ($req === null) {
            throw new \RuntimeException($this->name().' tracking is not available for this parcel');
        }
        $http = $this->http()->withHeaders($req['headers']);
        $r = $req['method'] === 'POST' ? $http->asJson()->post($req['url'], $req['json'] ?? []) : $http->get($req['url']);
        $data = $this->ok($r, 'tracking');

        return ['status' => $this->parseStatus($data) ?: 'unknown', 'details' => $data];
    }

    public function ready(): void
    {
        $missing = $this->missing();
        if ($missing !== []) {
            throw new \RuntimeException($this->name().' API credentials not configured: '.implode(', ', $missing));
        }
    }

    protected function setting(string $k): string
    {
        $v = $this->settings[$k] ?? '';

        return is_scalar($v) ? trim((string) $v) : '';
    }

    /** @param array<string, string> $fields label => value */
    protected static function need(array $fields): array
    {
        return array_keys(array_filter($fields, fn ($v) => $v === ''));
    }

    protected function http(): PendingRequest
    {
        return Http::timeout(self::TIMEOUT)->acceptJson();
    }

    /** Decoded JSON of a successful answer; otherwise the courier's own words. */
    protected function ok(HttpResponse $r, string $doing): array
    {
        $data = json_decode($r->body(), true);
        if ($r->successful() && is_array($data)) {
            return $data;
        }
        throw new \RuntimeException($this->name()." $doing failed: ".$this->reason($r, $data));
    }

    protected function reason(HttpResponse $r, mixed $data): string
    {
        if (is_array($data)) {
            $parts = [];
            array_walk_recursive($data, function ($v, $k) use (&$parts) {
                if (is_string($v) && $v !== '' && ! in_array($k, ['type', 'code', 'status'], true)) {
                    $parts[] = is_string($k) && $k !== 'message' ? "$k: $v" : $v;
                }
            });
            if ($parts !== []) {
                return mb_substr(implode('; ', array_unique($parts)), 0, 300)." (HTTP {$r->status()})";
            }
        }

        return 'HTTP '.$r->status().'. কুরিয়ারের সার্ভার থেকে সঠিক উত্তর আসেনি।';
    }

    protected function phone(array $p): string
    {
        return CourierApi::normalizeBDPhone((string) ($p['recipient_phone'] ?? ''));
    }

    protected static function loc(array $p, string $k): string
    {
        $v = $p['location'][$k] ?? '';

        return is_scalar($v) ? trim((string) $v) : '';
    }

    protected static function money(mixed $v): ?float
    {
        return is_numeric($v) && (float) $v >= 0 && (float) $v < 1000000 ? round((float) $v, 2) : null;
    }

    protected static function str(mixed $v): string
    {
        return is_scalar($v) ? trim((string) $v) : '';
    }

    protected static function event(mixed $cid, mixed $tracking, mixed $reference, mixed $status, mixed $charge = null, mixed $cod = null): array
    {
        return ['consignment_id' => self::str($cid), 'tracking_code' => self::str($tracking), 'reference' => self::str($reference),
            'status' => self::str($status), 'charge' => self::money($charge), 'cod' => self::money($cod)];
    }

    /** @return list<array{id: string, name: string}> */
    protected static function options(mixed $rows, string $id, string $name): array
    {
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $r) {
            if (is_array($r) && self::str($r[$id] ?? null) !== '') {
                $out[] = ['id' => self::str($r[$id]), 'name' => self::str($r[$name] ?? $r[$id])];
            }
        }

        return $out;
    }
}
