<?php

namespace App\Support\Meta;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Best-effort record of what went to Meta and what Meta answered, in meta_event_log (Admin → Meta events).
 * source: browser (the page asked us to send its server copy) or server (OrderPlaced / Purchase). Never throws.
 */
final class MetaEventLog
{
    /** @param list<array> $events Conversions API events as sent */
    public static function write(array $events, string $source, bool $success, ?int $httpStatus, ?string $orderId = null): void
    {
        try {
            $now = now('UTC')->format('Y-m-d H:i:s.u');
            $rows = [];
            foreach ($events as $e) {
                $url = is_string($e['event_source_url'] ?? null) ? (string) parse_url($e['event_source_url'], PHP_URL_PATH) : null;
                $rows[] = [
                    'id' => (string) Str::uuid(),
                    'created_at' => $now,
                    'event_name' => substr((string) ($e['event_name'] ?? '?'), 0, 64),
                    'event_id' => isset($e['event_id']) ? substr((string) $e['event_id'], 0, 255) : null,
                    'order_id' => $orderId,
                    'source' => $source,
                    'http_status' => $httpStatus,
                    'success' => $success,
                    'event_url' => $url !== null && $url !== '' ? substr($url, 0, 512) : null,
                    'has_fbc' => ! empty($e['user_data']['fbc']),
                    'has_ipv6' => str_contains((string) ($e['user_data']['client_ip_address'] ?? ''), ':'),
                ];
            }
            foreach (array_chunk($rows, 200) as $chunk) {
                DB::table('meta_event_log')->insert($chunk);
            }
        } catch (\Throwable) {
            // monitoring only
        }
    }

    public static function prune(int $days = 30): int
    {
        return DB::table('meta_event_log')->where('created_at', '<', now('UTC')->subDays($days)->format('Y-m-d H:i:s'))->delete();
    }
}
