<?php

namespace App\Support\Meta;

use App\Support\Db\Rows;
use App\Support\Orders\OrderEffects;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Port of supabase/functions/meta-capi: one Conversions API event to the Graph API (v26.0; v21.0 is removed on 21 Jan 2027). The access token
 * is read only from the staff-only meta_tracking_secrets row, never from the public config row.
 *
 * @return array{0: int, 1: array} HTTP status and JSON body, as the function answered.
 */
final class MetaCapi
{
    public const GRAPH = 'https://graph.facebook.com/v26.0';

    /** @param ?string $orderPlacedFor server-owned OrderPlaced: use the visitor saved on this order */
    public static function send(array $body, ?string $ip, ?string $userAgent, ?string $orderPlacedFor = null, ?string $testEventCode = null): array
    {
        try {
            if ($early = self::precheck($body, $cfg)) {
                return $early;
            }
            $event = self::event($body, $ip, $userAgent, $orderPlacedFor, $cfg);
            [$ok, $status, $meta] = self::post($cfg, [$event], $testEventCode);
            if ($testEventCode === null) {
                MetaEventLog::write([$event], $orderPlacedFor !== null ? 'server' : 'browser', $ok, $status, $orderPlacedFor);
            }

            return [$ok ? 200 : 502, ['success' => $ok, 'status' => $status,
                'meta_response' => is_array($meta) ? $meta : new \stdClass,
                'endpoint_used' => $cfg['endpoint'] === $cfg['dataset'] ? 'dataset_id' : 'pixel_id']];
        } catch (\Throwable $e) {
            // Tracking is best-effort: a transient failure never breaks a storefront page.
            return [202, ['success' => false, 'skipped' => true, 'reason' => $e->getMessage() ?: 'Internal error']];
        }
    }

    /**
     * Browser events on a busy shared host: answer at once and let the scheduler send them in
     * batches (zabely:send-meta-events, every minute), so no PHP worker waits on Facebook.
     * Same early answers as send() when tracking is off or not configured.
     */
    public static function queue(array $body, ?string $ip, ?string $userAgent): array
    {
        try {
            if ($early = self::precheck($body, $cfg)) {
                return $early;
            }
            DB::table('meta_event_queue')->insert([
                'body' => json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                'ip' => $ip !== null ? substr($ip, 0, 64) : null,
                'user_agent' => $userAgent !== null ? substr($userAgent, 0, 1000) : null,
                'attempts' => 0,
                'created_at' => now(),
            ]);

            return [202, ['success' => true, 'queued' => true]];
        } catch (\Throwable $e) {
            return [202, ['success' => false, 'skipped' => true, 'reason' => $e->getMessage() ?: 'Internal error']];
        }
    }

    /**
     * Send queued browser events, up to 500 per Graph call. Returns [sent, dropped].
     *
     * One bad event makes Facebook refuse the whole call, so a refused batch is split in halves and resent until only
     * the bad events are left; they alone are dropped. Rate limits, outages, timeouts and token problems keep the
     * events for the next run; nothing older than Meta's 7-day window is kept.
     */
    public static function flushQueue(int $limit = 500): array
    {
        $stale = DB::table('meta_event_queue')->where('created_at', '<', now()->subDays(7)->addHour())->delete();
        $rows = DB::table('meta_event_queue')->orderBy('id')->limit($limit)->get();
        if ($rows->isEmpty()) {
            return [0, $stale];
        }
        $ids = $rows->pluck('id')->all();
        $cfg = null;
        if (self::precheck(['event_name' => 'x', 'event_id' => 'x'], $cfg)) {
            // Tracking was switched off after these were queued: drop them, as send() would have.
            DB::table('meta_event_queue')->whereIn('id', $ids)->delete();

            return [0, $stale + count($ids)];
        }
        $pairs = [];
        $malformed = [];
        foreach ($rows as $r) {
            $body = json_decode((string) $r->body, true);
            try {
                $pairs[] = [$r->id, self::event(is_array($body) ? $body : [], $r->ip, $r->user_agent, null, $cfg)];
            } catch (\Throwable) {
                $malformed[] = $r->id; // never sendable
            }
        }
        if ($malformed !== []) {
            DB::table('meta_event_queue')->whereIn('id', $malformed)->delete();
        }
        $done = ['sent' => [], 'invalid' => [], 'retry' => []];
        if ($pairs !== []) {
            self::sendSplitting($cfg, $pairs, $done);
        }
        $finished = [...$done['sent'], ...$done['invalid']];
        if ($finished !== []) {
            DB::table('meta_event_queue')->whereIn('id', $finished)->delete();
        }
        if ($done['invalid'] !== []) {
            logger()->warning('Meta CAPI refused events', ['events' => count($done['invalid'])]);
        }
        if ($done['retry'] !== []) {
            DB::table('meta_event_queue')->whereIn('id', $done['retry'])->increment('attempts');
        }

        return [count($done['sent']), $stale + count($malformed) + count($done['invalid'])];
    }

    /** @param list<array{0: int, 1: array}> $pairs queue row id + event */
    private static function sendSplitting(array $cfg, array $pairs, array &$done): void
    {
        $events = array_column($pairs, 1);
        try {
            [$ok, $status, $meta] = self::post($cfg, $events, null);
        } catch (\Throwable) {
            [$ok, $status, $meta] = [false, 0, null]; // timeout / connection: try again next run
        }
        $class = $ok ? 'sent' : self::failureClass($status, $meta);
        if ($class === 'invalid' && count($pairs) > 1) {
            // Not logged here: each event is logged once, with the answer its own smaller batch gets.
            $half = intdiv(count($pairs), 2);
            self::sendSplitting($cfg, array_slice($pairs, 0, $half), $done);
            self::sendSplitting($cfg, array_slice($pairs, $half), $done);

            return;
        }
        MetaEventLog::write($events, 'browser', $ok, $status);
        array_push($done[$class], ...array_column($pairs, 0));
    }

    /** 'retry' for rate limits, outages and token/permission trouble (a resend can work later); 'invalid' otherwise. */
    private static function failureClass(int $status, mixed $meta): string
    {
        if ($status === 0 || $status === 429 || $status >= 500) {
            return 'retry';
        }
        $code = is_array($meta) ? (int) ($meta['error']['code'] ?? 0) : 0;
        // 1/2 temporary, 4/17/32/613/80004 rate limits, 10/200-299 permissions, 102/190 token. 100 (invalid parameter) is the event's own fault.
        if (in_array($code, [1, 2, 4, 10, 17, 32, 102, 190, 613, 80004], true) || ($code >= 200 && $code < 300)) {
            return 'retry';
        }

        return 'invalid';
    }

    /** The early answers of the original function; fills $cfg when the event can be sent. */
    private static function precheck(array $body, ?array &$cfg): ?array
    {
        if (empty($body['event_name']) || empty($body['event_id'])) {
            return [400, ['error' => 'event_name and event_id are required']];
        }
        $rows = DB::table('site_settings')->whereIn('key', ['meta_tracking_config', 'meta_tracking_secrets'])->pluck('value', 'key');
        $config = isset($rows['meta_tracking_config']) ? json_decode((string) $rows['meta_tracking_config'], true) : null;
        if (! $config) {
            return [404, ['error' => 'Meta tracking config not found']];
        }
        $config = is_array($config) ? $config : [];
        $secrets = isset($rows['meta_tracking_secrets']) ? json_decode((string) $rows['meta_tracking_secrets'], true) : [];
        $secrets = is_array($secrets) ? $secrets : [];
        $pixel = ($config['pixel_id'] ?? null) ?: null;
        $dataset = ($config['dataset_id'] ?? null) ?: null;
        $token = ($secrets['capi_access_token'] ?? null) ?: null;
        if (empty($config['server_capi_enabled'])) {
            return [200, ['message' => 'Server CAPI is disabled']];
        }
        if (! $pixel || ! $token) {
            return [400, ['error' => 'Pixel ID or Access Token not configured']];
        }
        $cfg = ['config' => $config, 'pixel' => $pixel, 'dataset' => $dataset, 'token' => $token,
            'endpoint' => $dataset ?: $pixel, 'site_url' => ($config['site_url'] ?? null) ?: 'https://chinastorebdb.com'];
        $cfg['extras'] = self::extraTargets($config, [$pixel, $dataset]);

        return null;
    }

    private static function event(array $body, ?string $ip, ?string $userAgent, ?string $orderPlacedFor, array $cfg): array
    {
        $allowed = ($cfg['config']['purchase_customer_matching'] ?? null) === true;
        $user = MetaMatching::matchingData($body, $allowed);
        // A returning buyer (signed cookie, set by the server after an order): their hashed details from the database
        // fill what the page did not send, and their customer ID joins the visitor ID.
        if ($allowed && $orderPlacedFor === null && is_string($body['server_customer_id'] ?? null)) {
            $known = ReturningCustomer::matching($body['server_customer_id']);
            foreach (['ph', 'fn', 'ln', 'ct', 'st', 'zp', 'country'] as $k) {
                if (! isset($user[$k]) && ! empty($known[$k])) {
                    $user[$k] = [MetaMatching::hash((string) $known[$k])];
                }
            }
            if (! empty($known['customer_external_id'])) {
                $user['external_id'] = array_values(array_unique([...(array) ($user['external_id'] ?? []), $known['customer_external_id']]));
            }
        }
        if ($ip) {
            $user['client_ip_address'] = $ip;
        }
        // The visitor's IPv6 as their browser saw it (this host is IPv4-only, so the connection shows the shared
        // mobile IPv4): the same address the Pixel reports, so Meta can match the two copies.
        if ($hint = MetaMatching::publicIpv6($body['client_ip_hint'] ?? null)) {
            $user['client_ip_address'] = $hint;
        }
        $user['client_user_agent'] = ($body['client_user_agent'] ?? null) ?: ($userAgent ?? '');
        $savedSource = null;
        if ($orderPlacedFor !== null) {
            $order = DB::table('orders')->where('id', $orderPlacedFor)
                ->first(['ip_address', 'meta_client_ip', 'meta_client_user_agent', 'meta_checkout_url', 'fbp', 'fbc', 'meta_click_time', 'fb_click_id', 'device_id', 'customer_phone']);
            if (! $order) {
                throw new \RuntimeException('Committed order unavailable');
            }
            unset($user['client_ip_address'], $user['client_user_agent']);
            $user = array_merge($user, MetaMatching::originalVisitor(Rows::json('orders', $order)));
            $savedSource = OrderEffects::sourceUrl($order->meta_checkout_url);
            // The buyer as a customer (same ID on every later order and on Purchase), next to the browsing visitor.
            if (isset($user['external_id']) && ($cfg['config']['purchase_customer_matching'] ?? null) === true && ($cid = MetaMatching::customerId($order->customer_phone))) {
                $user['external_id'] = array_values(array_unique([...(array) $user['external_id'], $cid]));
            }
        }

        $now = time();
        $t = $body['event_time'] ?? null;
        $t = is_numeric($t) ? (float) $t : NAN;
        $event = [
            'event_name' => $body['event_name'],
            'event_time' => is_finite($t) && $t <= $now + 60 && $t >= $now - 7 * 86400 ? (int) floor($t) : $now,
            'event_id' => $body['event_id'],
            'action_source' => 'website',
            'event_source_url' => $savedSource ?? OrderEffects::sourceUrl($body['event_source_url'] ?? null) ?? $cfg['site_url'],
            'user_data' => $user === [] ? new \stdClass : $user,
        ];
        $custom = $body['custom_data'] ?? [];
        if (is_array($custom) && $custom !== []) {
            $event['custom_data'] = $custom;
        }

        return $event;
    }

    /** @return array{0: bool, 1: int, 2: mixed} */
    private static function post(array $cfg, array $events, ?string $testEventCode): array
    {
        $payload = ['data' => $events] + ($testEventCode ? ['test_event_code' => $testEventCode] : []);
        $res = Http::timeout(count($events) > 1 ? 30 : 8)->withBody(json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), 'application/json')
            ->post(self::GRAPH.'/'.$cfg['endpoint'].'/events?access_token='.$cfg['token']);
        // The same events (same event_id) to the additional Pixels, only once the main Pixel took them, never test events.
        if ($res->successful() && $testEventCode === null && ! empty($cfg['extras'])) {
            self::fanOut($cfg['extras'], $events);
        }

        return [$res->successful(), $res->status(), json_decode($res->body(), true)];
    }

    /**
     * Additional Pixels (Admin → Settings → Meta → Additional Pixels) that get every server event the main Pixel gets.
     * Each needs its own Conversions API token (site_settings meta_extra_capi_<pixel id>, staff-only), skipped without one.
     *
     * @return list<array{endpoint: string, token: string}>
     */
    public static function extraTargets(array $config, array $mainIds): array
    {
        $list = is_array($config['extra_pixels'] ?? null) ? $config['extra_pixels'] : [];
        if ($list === []) {
            return [];
        }
        $tokens = [];
        foreach (DB::table('site_settings')->where('key', 'like', 'meta_extra_capi_%')->pluck('value', 'key') as $key => $raw) {
            $v = is_string($raw) ? json_decode($raw, true) : null;
            $tokens[substr((string) $key, strlen('meta_extra_capi_'))] = is_array($v) ? ($v['token'] ?? null) : null;
        }
        $out = [];
        foreach ($list as $p) {
            $id = is_array($p) ? (string) ($p['id'] ?? '') : '';
            $token = $tokens[$id] ?? null;
            if (! preg_match('/^\d{5,30}$/', $id) || in_array($id, $mainIds, true) || ($p['server'] ?? true) === false || ! is_string($token) || $token === '') {
                continue;
            }
            $out[$id] = ['endpoint' => $id, 'token' => $token];
        }

        return array_values(array_slice($out, 0, 5));
    }

    /** Best-effort copies to the additional Pixels, one after another; a failure there is logged and never affects the main Pixel. */
    public static function fanOut(array $targets, array $events): void
    {
        if ($targets === []) {
            return;
        }
        $body = json_encode(['data' => array_values($events)], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        foreach ($targets as $t) {
            try {
                $r = Http::timeout(8)->withBody($body, 'application/json')->post(self::GRAPH.'/'.$t['endpoint'].'/events?access_token='.$t['token']);
                if (! $r->successful()) {
                    logger()->warning('META_EXTRA_PIXEL_FAILED', ['pixel' => $t['endpoint'], 'status' => $r->status(),
                        'error' => mb_substr((string) ($r->json('error.message') ?? ''), 0, 200), 'events' => count($events)]);
                }
            } catch (\Throwable $e) {
                logger()->warning('META_EXTRA_PIXEL_FAILED', ['pixel' => $t['endpoint'], 'error' => mb_substr($e->getMessage(), 0, 200)]);
            }
        }
    }
}
