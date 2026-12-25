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
        if (! $cfg['events'][$key]['on'] || WhatsApp::adminPhones() === []) {
            return;
        }
        $text = WhatsApp::render($cfg['events'][$key]['body'], $vars + self::adminVars($order));
        foreach (WhatsApp::adminPhones() as $phone) {
            WhatsApp::queue($key, "order:{$order->id}:$key:$phone", $phone, $text, $order->id);
        }
    }

    /** The template variables for one order. */
    public static function vars(object $order, ?string $tracking = null): array
    {
        $lines = implode("\n", array_map(fn ($i) => '• '.$i['name'].' × '.$i['qty'], self::items($order)));
        $courier = $order->courier_id ? DB::table('couriers')->where('id', $order->courier_id)->value('code') : null;
        $tracking = $tracking ?: ($order->tracking_code ?? null);
        $link = ($tracking && $courier) ? match ($courier) {
            'steadfast' => "https://steadfast.com.bd/t/$tracking",
            'pathao' => 'https://merchant.pathao.com/tracking?consignment_id='.(($order->consignment_id ?? null) ?: $tracking),
            'redx' => "https://redx.com.bd/track-parcel/?trackingId=$tracking",
            default => '',
        } : '';
        $site = rtrim((string) (config('app.url') ?: 'https://chinastorebdb.com'), '/');
        $first = trim(explode(' ', trim((string) $order->customer_name))[0] ?? '');

        return [
            'name' => $first !== '' ? $first : 'সম্মানিত গ্রাহক',
            'full_name' => trim((string) $order->customer_name),
            'order_number' => (string) $order->order_number,
            'total' => Values::number((string) $order->total),
            'phone' => (string) $order->customer_phone,
            'address' => trim((string) ($order->customer_address ?? '')),
            'items' => $lines,
            'items_priced' => implode("\n", array_map(fn ($i) => '• '.$i['name'].' × '.$i['qty'].' = ৳'.Values::number((string) ($i['price'] * $i['qty'])), self::items($order))),
            'subtotal' => Values::number((string) ($order->subtotal ?? $order->total)),
            'shipping' => Values::number((string) ($order->shipping_cost ?? 0)),
            'discount' => (float) ($order->discount_amount ?? 0) > 0 ? '৳'.Values::number((string) $order->discount_amount) : '',
            'phone_local' => self::local((string) $order->customer_phone),
            'tracking_code' => (string) ($tracking ?? ''),
            'tracking_link' => $link,
            'status' => (string) $order->status,
            'site_name' => 'ChinaStoreBD',
            'site_url' => $site,
            // Short link by order number (incomplete orders have none yet: their id).
            'admin_url' => $site.'/admin/orders/'.(($order->order_number ?? null) ?: $order->id),
        ];
    }

    /**
     * The ordered products: order_items for a placed order, the saved cart for an incomplete one.
     *
     * @return list<array{name: string, qty: int, price: float}>
     */
    public static function items(object $order): array
    {
        $out = [];
        foreach (DB::table('order_items')->where('order_id', $order->id)->orderBy('created_at')->limit(15)
            ->get(['product_name', 'quantity', 'product_price', 'size', 'color']) as $i) {
            $out[] = ['name' => self::label((string) $i->product_name, $i->size ?? null, $i->color ?? null), 'qty' => (int) $i->quantity, 'price' => (float) $i->product_price];
        }
        if ($out === []) {
            $notes = json_decode((string) ($order->notes ?? ''), true);
            foreach (array_slice(is_array($notes['cart_data'] ?? null) ? $notes['cart_data'] : [], 0, 15) as $c) {
                if (is_array($c)) {
                    $out[] = ['name' => self::label((string) ($c['productName'] ?? 'Product'), $c['size'] ?? null, $c['color'] ?? null),
                        'qty' => (int) ($c['quantity'] ?? 1), 'price' => (float) ($c['price'] ?? 0)];
                }
            }
        }

        return $out;
    }

    private static function label(string $name, mixed $size, mixed $color): string
    {
        $extra = array_filter([is_string($color) ? trim($color) : '', is_string($size) ? trim($size) : ''], fn ($v) => $v !== '');

        return trim($name).($extra ? ' ('.implode(', ', $extra).')' : '');
    }

    private static function local(string $phone): string
    {
        $d = preg_replace('/\D/', '', $phone);

        return str_starts_with($d, '880') ? substr($d, 2) : $d;
    }

    /**
     * For admin alerts only: the customer's courier rating (from the cache, or looked up now and cached) and their
     * earlier orders on this site, so the order can be judged from WhatsApp without opening the admin.
     */
    public static function adminVars(object $order): array
    {
        $line = 'পাওয়া যায়নি (অ্যাডমিনে চেক করুন)';
        $pct = '';
        try {
            [$status, $r] = \App\Support\Courier\CourierHistory::handle(['phone' => (string) $order->customer_phone]);
            if ($status === 200 && ($r['success'] ?? false) === true) {
                $total = (int) ($r['totalDeliveries'] ?? 0);
                $rating = isset($r['rating']) ? (int) round((float) $r['rating']) : null;
                if ($total === 0 || ($r['source'] ?? '') === 'new_customer') {
                    $line = '🆕 নতুন কাস্টমার (আগে কোনো কুরিয়ার রেকর্ড নেই)';
                } elseif ($rating !== null) {
                    $mark = $rating >= 80 ? '✅' : ($rating >= 60 ? '⚠️' : '❌');
                    $line = "$mark $rating% — মোট $total, ডেলিভারি ".(int) ($r['successfulDeliveries'] ?? 0).', বাতিল/ফেরত '.(int) ($r['failedDeliveries'] ?? 0);
                    $pct = "$rating%";
                }
            }
        } catch (\Throwable $e) {
            report($e);
        }
        $earlier = DB::table('orders')->where('customer_phone', $order->customer_phone)->where('id', '!=', $order->id)->where('is_deleted', 0)
            ->where('status', '!=', 'abandoned')->selectRaw("count(*) n, sum(case when status = 'delivered' then 1 else 0 end) d, sum(case when status in ('cancelled','returned') then 1 else 0 end) c")->first();
        $n = (int) ($earlier->n ?? 0);

        return [
            'courier_rating' => $line,
            'rating' => $pct,
            'previous_orders' => $n > 0 ? "🔁 আমাদের সাইটে আগের অর্ডার: $n (ডেলিভারি ".(int) $earlier->d.', বাতিল/ফেরত '.(int) $earlier->c.')' : '',
        ];
    }
}
