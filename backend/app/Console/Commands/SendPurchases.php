<?php

namespace App\Console\Commands;

use App\Functions\FbPurchaseEvent;
use App\Support\Meta\InstantPurchase;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Server-side safety net for Meta Purchase (scheduled every five minutes). Staff screens still send the Purchase the
 * moment an order is confirmed; this catches the ones that never left (tab closed, network drop, Meta error) and
 * retries failed ones with a growing pause. Same event id purchase_<order id>, so Meta never counts one twice.
 */
class SendPurchases extends Command
{
    protected $signature = 'zabely:send-purchases {--limit=50}';

    protected $description = 'Send Meta Purchase events that a staff browser did not deliver';

    /** Give the staff screen time to send it first. */
    private const GRACE_MINUTES = 3;

    private const MAX_TRIES = 12;

    public function handle(): int
    {
        if (! $this->trackingReady()) {
            return self::SUCCESS;
        }
        $from = Carbon::parse(FbPurchaseEvent::PURCHASE_SEND_FROM)->max(now('UTC')->subDays(8));
        $candidates = DB::table('orders as o')
            ->leftJoin('fb_purchase_events as p', 'p.order_id', '=', 'o.id')
            ->where(fn ($q) => $q->whereIn('o.status', FbPurchaseEvent::ELIGIBLE)
                ->orWhere(fn ($i) => $i->where('o.meta_purchase_instant', 1)->where('o.status', 'pending')))
            ->where('o.is_deleted', 0)
            ->where('o.created_at', '>=', $from->format('Y-m-d H:i:s'))
            ->where('o.updated_at', '<=', now('UTC')->subMinutes(self::GRACE_MINUTES)->format('Y-m-d H:i:s'))
            ->where(fn ($q) => $q->whereNull('p.id')->orWhere(fn ($f) => $f->where('p.status', '!=', 'sent')->where('p.retry_count', '<', self::MAX_TRIES)))
            ->orderBy('o.created_at')
            ->limit((int) $this->option('limit'))
            ->get(['o.id', 'p.retry_count', 'p.last_retry_at', 'p.created_at as purchase_created_at', 'p.status as purchase_status']);

        $sent = $failed = $skipped = 0;
        foreach ($candidates as $c) {
            if ($c->purchase_status !== null && ! $this->dueForRetry((int) $c->retry_count, $c->last_retry_at ?? $c->purchase_created_at)) {
                continue;
            }
            [$code, $out] = FbPurchaseEvent::deliver((string) $c->id);
            match (true) {
                ($out['status'] ?? null) === 'sent' => $sent++,
                ($out['status'] ?? null) === 'skipped', ($out['status'] ?? null) === 'already_sent', ($out['reason'] ?? null) === 'too_old' => $skipped++,
                default => $failed++,
            };
            if ($code >= 500 && ($out['status'] ?? null) !== 'failed') {
                logger()->warning('Purchase catch-up error', ['order' => $c->id, 'error' => $out['error'] ?? null]);
            }
        }
        // Instant orders confirmed since: the OrderConfirmed that did not go from a staff screen.
        DB::table('orders')->where('meta_purchase_instant', 1)->whereNull('meta_confirmed_sent_at')->whereIn('status', FbPurchaseEvent::ELIGIBLE)
            ->where('is_deleted', 0)->where('created_at', '>=', $from->format('Y-m-d H:i:s'))->orderBy('created_at')
            ->limit((int) $this->option('limit'))->pluck('id')->each(fn ($id) => InstantPurchase::confirmed((string) $id));
        if ($sent || $failed) {
            $this->line("purchases sent $sent, failed $failed, skipped $skipped");
        }

        return self::SUCCESS;
    }

    /** 5, 10, 20, 40 … minutes between tries, at most six hours. */
    private function dueForRetry(int $tries, ?string $last): bool
    {
        if ($last === null) {
            return true;
        }
        $wait = min(360, 5 * (2 ** min($tries, 7)));

        return Carbon::parse($last, 'UTC')->addMinutes($wait)->lte(now('UTC'));
    }

    private function trackingReady(): bool
    {
        $rows = DB::table('site_settings')->whereIn('key', ['meta_tracking_config', 'meta_tracking_secrets'])->pluck('value', 'key');
        $config = json_decode((string) ($rows['meta_tracking_config'] ?? ''), true);
        $secrets = json_decode((string) ($rows['meta_tracking_secrets'] ?? ''), true);

        return is_array($config) && ($config['server_capi_enabled'] ?? null) === true && ! empty($config['pixel_id'])
            && ((is_array($secrets) && ! empty($secrets['capi_access_token'])) || ! empty($config['capi_access_token']));
    }
}
