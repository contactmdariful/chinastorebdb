<?php

namespace App\Support\Meta;

use App\Functions\FbPurchaseEvent;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * "Manual Purchase control" off: a website order's Purchase goes as soon as it is placed (browser Pixel and server,
 * same event id), and confirming it later sends OrderConfirmed instead of a second Purchase. Orders that look fake
 * (blocked-list match, same phone again within 24 hours) are left to the confirm step.
 */
final class InstantPurchase
{
    private static function config(): array
    {
        $rows = DB::table('site_settings')->where('key', 'meta_tracking_config')->value('value');
        $config = json_decode((string) $rows, true);

        return is_array($config) ? $config : [];
    }

    /** Marks a just-placed order for an immediate Purchase when the setting and the order allow it. */
    public static function mark(string $orderId): bool
    {
        $config = self::config();
        // Absent means the manual (on-confirm) rule.
        if (($config['purchase_on_confirm'] ?? true) !== false || empty($config['pixel_id'])
            || (($config['server_capi_enabled'] ?? null) !== true && ($config['browser_pixel_enabled'] ?? null) !== true)) {
            return false;
        }
        $order = DB::table('orders')->where('id', $orderId)->first(['customer_phone', 'admin_notes', 'status', 'is_deleted']);
        if (! $order || $order->is_deleted || $order->status !== 'pending' || ! empty($order->admin_notes)) {
            return false;
        }
        $repeat = DB::table('orders')->where('id', '!=', $orderId)->where('customer_phone', $order->customer_phone)->where('is_deleted', 0)
            ->where('status', '!=', 'abandoned')->where('created_at', '>=', now('UTC')->subDay()->format('Y-m-d H:i:s'))->exists();
        if ($repeat) {
            return false;
        }
        DB::table('orders')->where('id', $orderId)->update(['meta_purchase_instant' => 1]);

        return true;
    }

    public static function marked(string $orderId): bool
    {
        return (bool) DB::table('orders')->where('id', $orderId)->value('meta_purchase_instant');
    }

    /** The quality signal for an instant order once staff confirm it: once, with the Purchase's own matching data. */
    public static function confirmed(string $orderId): bool
    {
        $order = DB::table('orders')->where('id', $orderId)->first(['status', 'is_deleted', 'meta_purchase_instant', 'meta_confirmed_sent_at']);
        if (! $order || $order->is_deleted || ! $order->meta_purchase_instant || $order->meta_confirmed_sent_at
            || ! in_array($order->status, FbPurchaseEvent::ELIGIBLE, true)) {
            return false;
        }
        $purchase = DB::table('fb_purchase_events')->where('order_id', $orderId)->where('status', 'sent')->value('payload');
        $event = json_decode((string) $purchase, true);
        $config = self::config();
        $secrets = json_decode((string) DB::table('site_settings')->where('key', 'meta_tracking_secrets')->value('value'), true);
        $token = ($secrets['capi_access_token'] ?? null) ?: ($config['capi_access_token'] ?? null);
        $endpoint = ($config['dataset_id'] ?? null) ?: ($config['pixel_id'] ?? null);
        if (! is_array($event) || ! $token || ! $endpoint || ($config['server_capi_enabled'] ?? null) !== true) {
            return false;
        }
        // Claim first, so the confirm screen and the scheduler cannot both send it.
        $claimed = DB::table('orders')->where('id', $orderId)->whereNull('meta_confirmed_sent_at')
            ->update(['meta_confirmed_sent_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        if (! $claimed) {
            return false;
        }
        $event = array_merge($event, ['event_name' => 'OrderConfirmed', 'event_id' => "confirmed_$orderId", 'event_time' => time()]);
        try {
            $res = Http::timeout(15)->withBody(json_encode(['data' => [$event]], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), 'application/json')
                ->post(MetaCapi::GRAPH.'/'.$endpoint.'/events?access_token='.$token);
            $ok = $res->successful();
            MetaEventLog::write([$event], 'server', $ok, $res->status(), $orderId);
        } catch (\Throwable) {
            $ok = false;
        }
        if (! $ok) {
            DB::table('orders')->where('id', $orderId)->update(['meta_confirmed_sent_at' => null]);
        }

        return $ok;
    }
}
