<?php

namespace App\Support\WhatsApp;

use App\Support\Rest\Values;
use App\Support\Sms\SmsPolicy;
use Illuminate\Support\Facades\DB;

/**
 * Order messages on WhatsApp, next to the SMS ones: called at the start of OrderNotifier::handle with the same
 * input, so every place that sends a status SMS (new order, admin status change, courier webhook / poll, delayed
 * incomplete alert) also queues the WhatsApp copy. Independent of the SMS settings, and it never throws.
 */
final class WhatsAppOrders
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public static function notify(mixed $input, bool $internal): void
    {
        try {
            if (! is_array($input) || ! is_string($input['new_status'] ?? null)) {
                return;
            }
            $cfg = WhatsApp::config();
            if (! $cfg['enabled']) {
                return;
            }
            $status = $input['new_status'];
            $id = is_string($input['order_id'] ?? null) && preg_match(self::UUID, $input['order_id']) ? strtolower($input['order_id']) : null;
            $number = is_string($input['order_number'] ?? null) ? $input['order_number'] : null;
            if (! $id && ! $number) {
                return;
            }
            $q = DB::table('orders');
            $id ? $q->where('id', $id) : $q->where('order_number', $number);
            $found = $q->limit(2)->get();
            if ($found->count() !== 1) {
                return;
            }
            $order = $found[0];
            if ((int) $order->is_deleted || $order->status !== $status) {
                return; // stale: the order moved on before this ran
            }
            $tracking = is_string($input['tracking_code'] ?? null) && $input['tracking_code'] !== '' ? $input['tracking_code'] : $order->tracking_code;
            $vars = self::vars($order, $tracking);

            if ($status === 'abandoned') {
                if ($internal && SmsPolicy::incompleteAlertEligible($order)) {
                    self::toAdmins('admin_incomplete', $cfg, $order, $vars);
                }

                return;
            }
            if ($status === 'pending' && $internal && ($input['order_created'] ?? null) === true) {
                self::toAdmins('admin_new_order', $cfg, $order, $vars);
            }
            $key = 'order_'.$status;
            if (isset($cfg['events'][$key]) && $cfg['events'][$key]['on']) {
                WhatsApp::queue($key, "order:{$order->id}:$status", (string) $order->customer_phone, WhatsApp::render($cfg['events'][$key]['body'], $vars), $order->id);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    private static function toAdmins(string $key, array $cfg, object $order, array $vars): void
    {
        if (! $cfg['events'][$key]['on']) {
            return;
        }
        $text = WhatsApp::render($cfg['events'][$key]['body'], $vars);
        foreach (WhatsApp::adminPhones() as $phone) {
            WhatsApp::queue($key, "order:{$order->id}:$key:$phone", $phone, $text, $order->id);
        }
    }

    /** The template variables for one order. */
    public static function vars(object $order, ?string $tracking = null): array
    {
        $items = DB::table('order_items')->where('order_id', $order->id)->orderBy('id')->limit(10)->get(['product_name', 'quantity']);
        $lines = $items->map(fn ($i) => '• '.trim((string) $i->product_name).' × '.(int) $i->quantity)->implode("\n");
        $courier = $order->courier_id ? DB::table('couriers')->where('id', $order->courier_id)->value('code') : null;
        $tracking = $tracking ?: ($order->tracking_code ?? null);
        $link = ($tracking && $courier) ? match ($courier) {
            'steadfast' => "https://steadfast.com.bd/t/$tracking",
            'pathao' => 'https://merchant.pathao.com/tracking?consignment_id='.(($order->consignment_id ?? null) ?: $tracking),
            'redx' => "https://redx.com.bd/track-parcel/?trackingId=$tracking",
            default => '',
        } : '';
        $site = rtrim((string) (config('app.url') ?: 'https://zabely.com'), '/');
        $first = trim(explode(' ', trim((string) $order->customer_name))[0] ?? '');

        return [
            'name' => $first !== '' ? $first : 'সম্মানিত গ্রাহক',
            'full_name' => trim((string) $order->customer_name),
            'order_number' => (string) $order->order_number,
            'total' => Values::number((string) $order->total),
            'phone' => (string) $order->customer_phone,
            'address' => trim((string) ($order->customer_address ?? '')),
            'items' => $lines,
            'tracking_code' => (string) ($tracking ?? ''),
            'tracking_link' => $link,
            'status' => (string) $order->status,
            'site_name' => 'Zabely.com',
            'site_url' => $site,
            'admin_url' => $site.'/admin/orders/'.$order->id,
        ];
    }
}
