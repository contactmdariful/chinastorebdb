<?php

namespace App\Functions;

use App\Support\Courier\CourierSync;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/sync-courier-status: admin "Sync" (with order_ids) and the scheduled
 * run (zabely:sync-courier-status every 30 minutes, replacing the pg_cron job). Like the original it
 * needs no sign-in: it only re-reads parcel status from the courier and accepts no other input.
 */
final class SyncCourierStatus extends EdgeFunction
{
    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma'] + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        @set_time_limit(150); // the run stops itself after 90 s (budgetMs)
        $body = [];
        if ($request->isMethod('POST') && $request->header('content-length') !== '0') {
            $decoded = json_decode($request->getContent(), true);
            $body = is_array($decoded) ? $decoded : [];
        }
        $ids = is_array($body['order_ids'] ?? null) && array_is_list($body['order_ids'])
            ? array_slice(array_values(array_filter($body['order_ids'], fn ($v) => is_string($v)
                && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $v))), 0, 500)
            : [];
        try {
            return $this->json(CourierSync::run(array_map('strtolower', $ids)));
        } catch (\Throwable $e) {
            Log::error('SYNC_COURIER_STATUS_E01', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'sync_failed'], 500);
        }
    }
}
