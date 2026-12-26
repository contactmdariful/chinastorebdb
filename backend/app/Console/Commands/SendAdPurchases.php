<?php

namespace App\Console\Commands;

use App\Functions\FbPurchaseEvent;
use App\Functions\TiktokEvents;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Reports an order as a purchase to TikTok (Events API) only AFTER staff have confirmed it (scheduled every five minutes).
 * Placed, pending, cancelled, returned and incomplete orders are never reported. Each order is sent once (event id
 * purchase_<order id>); a failed send is retried with a growing pause. Does nothing until TikTok's Events API is switched
 * on and a token is saved in Admin → Marketing → Tracking hub. Orders placed before that point are not back-filled: only
 * orders from the last three days are considered.
 */
class SendAdPurchases extends Command
{
    protected $signature = 'zabely:send-ad-purchases {--limit=50}';

    protected $description = 'Send confirmed orders to TikTok as purchases';

    private const GRACE_MINUTES = 3;

    private const MAX_TRIES = 8;

    private const WINDOW_DAYS = 3;

    public function handle(): int
    {
        $cred = TiktokEvents::credentials();
        if ($cred === null) {
            return self::SUCCESS;
        }
        $orders = DB::table('orders as o')
            ->leftJoin('ad_purchase_events as a', fn ($j) => $j->on('a.order_id', '=', 'o.id')->where('a.platform', '=', 'tiktok'))
            ->whereIn('o.status', FbPurchaseEvent::ELIGIBLE)
            ->where('o.is_deleted', 0)
            ->where('o.created_at', '>=', now('UTC')->subDays(self::WINDOW_DAYS)->format('Y-m-d H:i:s'))
            ->where('o.updated_at', '<=', now('UTC')->subMinutes(self::GRACE_MINUTES)->format('Y-m-d H:i:s'))
            ->where(fn ($q) => $q->whereNull('a.order_id')->orWhere(fn ($f) => $f->where('a.status', '!=', 'sent')->where('a.retry_count', '<', self::MAX_TRIES)))
            ->orderBy('o.created_at')->limit((int) $this->option('limit'))
            ->get(['o.*', 'a.retry_count as tries', 'a.last_try_at', 'a.status as ad_status']);

        $sent = $failed = 0;
        foreach ($orders as $o) {
            if ($o->ad_status !== null && ! $this->due((int) $o->tries, $o->last_try_at)) {
                continue;
            }
            [$ok, $message] = $this->deliver($o, $cred);
            $ok ? $sent++ : $failed++;
        }
        if ($sent || $failed) {
            $this->line("tiktok purchases sent $sent, failed $failed");
        }

        return self::SUCCESS;
    }

    /** @return array{0: bool, 1: string} */
    public function deliver(object $order, array $cred): array
    {
        $items = DB::table('order_items')->where('order_id', $order->id)->orderBy('created_at')->orderBy('id')->get(['product_id', 'product_name', 'product_price', 'quantity']);
        $email = $order->customer_id ? strtolower(trim((string) DB::table('customers')->where('id', $order->customer_id)->value('email'))) : '';
        $user = array_filter([
            'phone' => ($phone = TiktokEvents::phoneE164((string) $order->customer_phone)) ? TiktokEvents::hash($phone) : null,
            'email' => $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) ? TiktokEvents::hash($email) : null,
            'ip' => $order->meta_client_ip ?? null,
        ], fn ($x) => $x !== null && $x !== '');
        $confirmed = DB::table('order_events')->where('order_id', $order->id)->where('field', 'status')->where('new_value', 'confirmed')->orderBy('created_at')->value('created_at');
        $eventId = 'purchase_'.$order->id;
        $event = [
            'event' => 'CompletePayment',
            'event_time' => min(time(), (int) Carbon::parse($confirmed ?? $order->created_at, 'UTC')->format('U')),
            'event_id' => $eventId,
            'user' => $user,
            'properties' => [
                'content_type' => 'product', 'currency' => 'BDT', 'value' => (float) $order->total,
                'contents' => $items->map(fn ($i) => ['content_id' => (string) $i->product_id, 'content_name' => (string) $i->product_name, 'quantity' => (int) $i->quantity, 'price' => (float) $i->product_price])->all(),
            ],
            'page' => ['url' => 'https://'.parse_url((string) config('app.url'), PHP_URL_HOST).'/'],
        ];
        [$ok, $message] = TiktokEvents::post($event, $cred);

        $now = now('UTC')->format('Y-m-d H:i:s');
        $existing = DB::table('ad_purchase_events')->where(['order_id' => $order->id, 'platform' => 'tiktok'])->first();
        $row = ['event_id' => $eventId, 'status' => $ok ? 'sent' : 'failed', 'error_message' => $ok ? null : $message, 'last_try_at' => $now, 'sent_at' => $ok ? $now : null];
        if ($existing) {
            DB::table('ad_purchase_events')->where(['order_id' => $order->id, 'platform' => 'tiktok'])->update($row + ['retry_count' => $existing->retry_count + 1]);
        } else {
            DB::table('ad_purchase_events')->insert($row + ['order_id' => $order->id, 'platform' => 'tiktok', 'retry_count' => 0]);
        }

        return [$ok, $message];
    }

    /** 5, 10, 20, 40 … minutes between tries, at most six hours. */
    private function due(int $tries, ?string $last): bool
    {
        return $last === null || Carbon::parse($last, 'UTC')->addMinutes(min(360, 5 * (2 ** min($tries, 7))))->lte(now('UTC'));
    }
}
