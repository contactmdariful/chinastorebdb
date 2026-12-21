<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/check-duplicate-order: before checkout, tell the customer they already
 * have an open order for a product in the cart. Only product name, order number and status are returned.
 */
final class CheckDuplicateOrder extends EdgeFunction
{
    private const UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['duplicates' => []], 405);
        }
        $in = json_decode($request->getContent(), true);
        $phone = is_array($in) ? ($in['phone'] ?? null) : null;
        $ids = is_array($in) ? ($in['product_ids'] ?? null) : null;
        $len = fn (string $s) => intdiv(strlen((string) mb_convert_encoding($s, 'UTF-16LE', 'UTF-8')), 2);
        $valid = is_array($in) && ! (array_is_list($in) && $in !== [])
            && is_string($phone) && $len($phone) >= 10 && $len($phone) <= 20
            && is_array($ids) && array_is_list($ids) && count($ids) >= 1 && count($ids) <= 100
            && array_reduce($ids, fn ($ok, $id) => $ok && is_string($id) && preg_match(self::UUID, $id), true);
        if (! $valid) {
            return $this->json(['duplicates' => []], 400);
        }

        try {
            $orders = DB::table('orders')->whereIn('customer_phone', self::phoneVariants($phone))->where('is_deleted', 0)
                ->whereNotIn('status', ['delivered', 'abandoned'])->orderByDesc('created_at')->limit(25)
                ->get(['id', 'order_number', 'status']);
            if ($orders->isEmpty()) {
                return $this->json(['duplicates' => []]);
            }
            $items = DB::table('order_items')->whereIn('order_id', $orders->pluck('id'))->whereIn('product_id', array_map('strtolower', $ids))
                ->orderBy('created_at')->orderBy('id')->get(['order_id', 'product_id', 'product_name']);
        } catch (\Throwable) {
            return $this->json(['duplicates' => []]);
        }

        $byId = $orders->keyBy('id');
        $seen = [];
        $duplicates = [];
        foreach ($items as $item) {
            $key = $item->order_id.':'.$item->product_id;
            $order = $byId[$item->order_id] ?? null;
            if (! $order || isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $duplicates[] = [
                'productName' => $item->product_name,
                'orderNumber' => $order->order_number ?: substr($order->id, 0, 8),
                'status' => $order->status,
                'warningType' => in_array($order->status, ['cancelled', 'returned'], true) ? 'cancelled' : 'active',
            ];
        }

        return $this->json(['duplicates' => $duplicates]);
    }

    /** The phone as typed, digits only, 01…, 8801… and +8801… */
    public static function phoneVariants(string $phone): array
    {
        $digits = preg_replace('/[^0-9]/', '', $phone);
        $local = str_starts_with($digits, '880') ? '0'.substr($digits, 3) : (str_starts_with($digits, '1') ? '0'.$digits : $digits);

        return array_values(array_unique([$phone, $digits, $local, '880'.substr($local, 1), '+880'.substr($local, 1)]));
    }
}
