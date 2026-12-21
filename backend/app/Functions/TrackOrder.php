<?php

namespace App\Functions;

use App\Support\Db\Rows;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/track-order + _shared/publicOrderView.ts: a customer's orders by order
 * number or phone, with only the fields the tracking page shows and the name/address masked.
 */
final class TrackOrder extends EdgeFunction
{
    private const ORDER_FIELDS = ['id', 'order_number', 'status', 'created_at', 'updated_at', 'total', 'subtotal',
        'shipping_cost', 'shipping_zone', 'tracking_code'];

    private const ITEM_FIELDS = ['id', 'order_id', 'product_id', 'product_name', 'product_price', 'size', 'color', 'quantity', 'total'];

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $in = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($in)) {
                throw new \RuntimeException('Invalid body');
            }
            $phone = $in['phone'] ?? null;
            $orderNumber = $in['order_number'] ?? null;
            if (! $phone && ! $orderNumber) {
                return $this->json(['error' => 'Phone number or Order ID is required'], 400);
            }

            $orders = collect();
            if ($orderNumber && is_string($orderNumber)) {
                $orders = DB::table('orders')->where('order_number', self::jsTrim($orderNumber))->where('is_deleted', 0)
                    ->orderByDesc('created_at')->get();
            } elseif ($phone && is_string($phone)) {
                $p = preg_replace('/\D/', '', $phone);
                if (! str_starts_with($p, '880')) {
                    $p = str_starts_with($p, '0') ? '880'.substr($p, 1) : '880'.$p;
                }
                if (! preg_match('/^880[13-9]\d{9}$/', $p)) {
                    return $this->json(['error' => 'Invalid phone number'], 400);
                }
                $orders = DB::table('orders')->where('customer_phone', $p)->where('is_deleted', 0)->orderByDesc('created_at')->get();
            }
            if ($orders->isEmpty()) {
                return $this->json(['orders' => []]);
            }

            $items = DB::table('order_items')->whereIn('order_id', $orders->pluck('id'))->orderBy('created_at')->orderBy('id')->get();
            $imageMap = [];
            $productIds = $items->pluck('product_id')->filter()->unique()->values();
            if ($productIds->isNotEmpty()) {
                foreach (DB::table('product_images')->whereIn('product_id', $productIds)->orderBy('sort_order')->get(['product_id', 'image_url']) as $img) {
                    $imageMap[$img->product_id] ??= $img->image_url;
                }
            }
            $itemRows = $items->map(fn ($i) => Rows::json('order_items', $i))->all();
            $view = $orders->map(fn ($o) => self::publicOrderView(Rows::json('orders', $o), $itemRows, $imageMap))->values()->all();

            return $this->json(['orders' => $view]);
        } catch (\Throwable $e) {
            Log::error('TRACK_ORDER_E02', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error'], 500);
        }
    }

    public static function publicOrderView(array $order, array $items, array $imageMap): array
    {
        $pick = fn (array $row, array $fields) => array_intersect_key($row, array_flip(array_values(array_filter($fields, fn ($f) => array_key_exists($f, $row)))));
        $view = [];
        foreach (self::ORDER_FIELDS as $f) {
            if (array_key_exists($f, $order)) {
                $view[$f] = $order[$f];
            }
        }
        $view['customer_name'] = self::maskName($order['customer_name'] ?? null);
        $view['customer_address'] = self::maskAddress($order['customer_address'] ?? null);
        $view['items'] = [];
        foreach ($items as $item) {
            if (($item['order_id'] ?? null) !== $order['id']) {
                continue;
            }
            $row = [];
            foreach (self::ITEM_FIELDS as $f) {
                if (array_key_exists($f, $item)) {
                    $row[$f] = $item[$f];
                }
            }
            $row['image_url'] = ($imageMap[(string) ($item['product_id'] ?? '')] ?? null) ?: null;
            $view['items'][] = $row;
        }

        return $view;
    }

    /** "Rahim Uddin Ahmed" → "Rahim U*** A***"; one word keeps at most its first 2 characters. */
    public static function maskName(mixed $value): string
    {
        $words = preg_split('/\s+/u', self::jsTrim((string) ($value ?? '')), -1, PREG_SPLIT_NO_EMPTY);
        if ($words === [] || $words === false) {
            return '';
        }
        if (count($words) === 1) {
            return implode('', array_slice(mb_str_split($words[0]), 0, 2)).'***';
        }

        return implode(' ', [$words[0], ...array_map(fn ($w) => mb_str_split($w)[0].'***', array_slice($words, 1))]);
    }

    /** Keeps only the last two address parts (usually area, district); otherwise a short prefix. */
    public static function maskAddress(mixed $value): string
    {
        $text = self::jsTrim((string) ($value ?? ''));
        if ($text === '') {
            return '';
        }
        $parts = array_values(array_filter(array_map([self::class, 'jsTrim'], preg_split('/[,،\n]+/u', $text)), fn ($p) => $p !== ''));
        if (count($parts) >= 3) {
            return '***, '.implode(', ', array_slice($parts, -2));
        }
        $chars = mb_str_split($text);

        return implode('', array_slice($chars, 0, min(8, (int) ceil(count($chars) / 3)))).'***';
    }

    private static function jsTrim(string $s): string
    {
        return preg_replace('/^[\s\x{FEFF}\x{A0}]+|[\s\x{FEFF}\x{A0}]+$/u', '', $s) ?? trim($s);
    }
}
