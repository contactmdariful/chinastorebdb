<?php

namespace App\Support\Courier;

use App\Support\Courier\Drivers\Driver;
use App\Support\Sms\OrderNotifier;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response as HttpResponse;
use Illuminate\Support\Facades\Http;

/**
 * Port of runCourierPoll + lookupWithPolicy (_shared/courierStatus.ts) and the lookups of
 * sync-courier-status. Up to `concurrency` parcels are looked up at once (Http::pool — the PHP
 * counterpart of Promise.all); each database decision stays one apply/release per parcel.
 */
final class CourierPoll
{
    public const DEFAULTS = ['maxOrders' => 500, 'batchSize' => 25, 'timeoutMs' => 10_000, 'pauseMs' => 200,
        'retryDelayMs' => 1_000, 'budgetMs' => 90_000, 'concurrency' => 4];

    // Retried once only after an explicit transient answer; timeouts and network failures wait for the next run.
    private const RETRYABLE_HTTP = [429, 502, 503, 504];

    /** @param array<string, object> $couriers id => {id, code, api_key, api_secret, is_active} */
    public function __construct(private array $couriers, private array $opts = [])
    {
        $this->opts = $opts + self::DEFAULTS;
    }

    /** @param list<string> $candidates order ids, walked once in this order */
    public function run(array $candidates): array
    {
        $o = $this->opts;
        $summary = ['checked' => 0, 'updated' => 0, 'skipped' => 0, 'ignored' => 0, 'stale' => 0, 'duplicate' => 0, 'errors' => [], 'updates' => []];
        $started = microtime(true);
        $overBudget = fn () => (microtime(true) - $started) * 1000 >= $o['budgetMs'];
        $seen = [];
        $cursor = 0;
        $release = function (array $order) {
            try {
                CourierDb::release($order['id'], $order['lease_token']);
            } catch (\Throwable) { /* the lease expires on its own */
            }
        };

        while ($summary['checked'] < $o['maxOrders']) {
            if ($overBudget()) {
                $summary['stopped'] = 'time_budget';
                break;
            }
            $limit = min($o['batchSize'], $o['maxOrders'] - $summary['checked']);
            $batch = [];
            while ($cursor < count($candidates) && $batch === []) {
                $chunk = array_slice($candidates, $cursor, $limit);
                $cursor += count($chunk);
                $batch = CourierDb::claim($limit, $chunk);
            }
            if ($batch === []) {
                break;
            }
            $fresh = array_values(array_filter($batch, fn ($x) => ! isset($seen[$x['id']])));
            foreach ($batch as $x) {
                if (isset($seen[$x['id']])) {
                    $release($x);
                }
            }
            if ($fresh === []) {
                break;
            }

            $width = max(1, (int) $o['concurrency']);
            foreach (array_chunk($fresh, $width) as $group) {
                $ready = [];
                foreach ($group as $order) {
                    if ($overBudget()) {
                        $summary['stopped'] = 'time_budget';
                        $release($order);

                        continue;
                    }
                    $seen[$order['id']] = true;
                    $summary['checked']++;
                    $courier = $this->couriers[$order['courier_id']] ?? null;
                    $code = $courier ? strtolower((string) $courier->code) : null;
                    if (! $courier || ! $courier->is_active || ! CourierStatus::isProvider($code)) {
                        $summary['skipped']++;
                        $release($order);

                        continue;
                    }
                    $ready[] = [$order, $code];
                }
                $lookups = $this->lookupMany($ready);
                foreach ($ready as $i => [$order, $code]) {
                    $released = false;
                    try {
                        $lookup = $lookups[$i];
                        if ($lookup['kind'] !== 'ok') {
                            $summary['errors'][] = ['order_id' => $order['id'], 'order_number' => $order['order_number'],
                                'error' => $lookup['kind'] === 'http' ? 'lookup_http_'.$lookup['status'] : 'lookup_'.$lookup['kind']];

                            continue;
                        }
                        $c = CourierStatus::classify($code, $lookup['raw']);
                        $result = CourierDb::apply(CourierStatus::input($order['id'], $c, 'polling', $order, $order['lease_token']));
                        $released = true; // the database releases the lease with every decision
                        if ($result['result'] !== 'failed' && ($signal = CourierStatus::returnSignal($c['rawStatus']))) {
                            CourierDb::returnSignal($order['id'], $signal, 'polling', $c['provider'].': '.$c['rawStatus']);
                        }
                        if ($result['result'] === 'applied') {
                            $summary['updated']++;
                            $to = $result['status'] ?? $order['status'];
                            $summary['updates'][] = ['order_id' => $order['id'], 'order_number' => $order['order_number'], 'from' => $order['status'], 'to' => $to];
                            // Partial Delivered has no customer SMS template; never send a delivery message for it.
                            if ($to !== 'partial_delivered') {
                                try {
                                    OrderNotifier::handle(['order_id' => $order['id'], 'new_status' => $to], false);
                                } catch (\Throwable) { /* notification never changes the order */
                                }
                            }
                        } elseif ($result['result'] === 'failed') {
                            $released = false;
                            $summary['errors'][] = ['order_id' => $order['id'], 'order_number' => $order['order_number'], 'error' => 'apply_'.($result['reason'] ?? 'failed')];
                        } else {
                            $summary[$result['result']]++;
                        }
                    } catch (\Throwable) {
                        $summary['errors'][] = ['order_id' => $order['id'], 'order_number' => $order['order_number'], 'error' => 'processing_failed'];
                    } finally {
                        if (! $released) {
                            $release($order);
                        }
                    }
                }
                usleep($o['pauseMs'] * 1000);
            }
        }

        return $summary;
    }

    /**
     * Courier status for several parcels at once, with lookupWithPolicy's single retry for 429/502/503/504.
     *
     * @param  list<array{0: array, 1: string}>  $items
     * @return list<array{kind: string, raw?: string, status?: int}>
     */
    private function lookupMany(array $items): array
    {
        $results = [];
        $requests = [];
        foreach ($items as $i => [$order, $code]) {
            $req = $this->driver($order['courier_id'], $code)?->statusRequest($order);
            if ($req === null) {
                $results[$i] = ['kind' => 'config'];
            } else {
                $requests[$i] = $req;
            }
        }
        $responses = $this->send($requests);
        $retry = [];
        foreach ($responses as $i => $r) {
            $results[$i] = $this->interpret($r, $items[$i][0]['courier_id'], $items[$i][1]);
            if ($results[$i]['kind'] === 'http' && in_array($results[$i]['status'], self::RETRYABLE_HTTP, true)) {
                $retry[$i] = $requests[$i];
            }
        }
        if ($retry !== []) {
            usleep($this->opts['retryDelayMs'] * 1000);
            foreach ($this->send($retry) as $i => $r) {
                $results[$i] = $this->interpret($r, $items[$i][0]['courier_id'], $items[$i][1]);
            }
        }
        ksort($results);

        return $results;
    }

    private function driver(string $courierId, string $code): ?Driver
    {
        $c = $this->couriers[$courierId] ?? null;
        $d = $c ? Driver::for($code, $c) : null;

        return $d && $d->missing() === [] ? $d : null;
    }

    /** @param array<int, array{url: string, headers: array}> $requests @return array<int, HttpResponse|\Throwable> */
    private function send(array $requests): array
    {
        if ($requests === []) {
            return [];
        }
        $timeout = $this->opts['timeoutMs'] / 1000;
        $keys = array_keys($requests);
        $responses = Http::pool(function (Pool $pool) use ($requests, $keys, $timeout) {
            return array_map(function ($k) use ($pool, $requests, $timeout) {
                $req = $requests[$k];
                $p = $pool->as((string) $k)->timeout($timeout)->withHeaders($req['headers']);

                return $req['method'] === 'POST' ? $p->asJson()->post($req['url'], $req['json'] ?? []) : $p->get($req['url']);
            }, $keys);
        });
        $out = [];
        foreach ($keys as $k) {
            $out[$k] = $responses[(string) $k] ?? new \RuntimeException('no response');
        }

        return $out;
    }

    private function interpret(mixed $r, string $courierId, string $code): array
    {
        if ($r instanceof \Throwable) {
            $m = strtolower($r->getMessage());

            return ['kind' => str_contains($m, 'timed out') || str_contains($m, 'curl error 28') ? 'timeout' : 'network'];
        }
        if (! $r instanceof HttpResponse) {
            return ['kind' => 'network'];
        }
        if (! $r->successful()) {
            return ['kind' => 'http', 'status' => $r->status()];
        }
        $raw = $this->driver($courierId, $code)?->parseStatus(json_decode($r->body(), true));

        return ['kind' => 'ok', 'raw' => is_string($raw) ? $raw : 'unknown'];
    }
}
