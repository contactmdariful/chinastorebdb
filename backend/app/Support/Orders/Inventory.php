<?php

namespace App\Support\Orders;

use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The admin's view of stock. product_variants.stock is what can still be sold; what is in the warehouse is that plus
 * the units reserved by orders that have not gone out. "Stock" on screen is the warehouse figure: it drops only when
 * a parcel is shipped and rises only when goods are received.
 */
final class Inventory
{
    /** Orders whose goods can be received back: see staff_receive_return. */
    private static function awaitingReturn()
    {
        return DB::table('orders as o')->where('o.is_deleted', 0)->where(fn ($q) => $q->whereNull('o.return_status')->orWhere('o.return_status', '!=', 'inspected'))
            ->where(fn ($q) => $q->whereIn('o.status', ['returned', 'partial_delivered'])
                ->orWhere(fn ($c) => $c->where('o.status', 'cancelled')->where(fn ($x) => $x->whereNotNull('o.consignment_id')->orWhereNotNull('o.stock_out_at'))->whereNull('o.stock_released_at')));
    }

    /** Orders behind one number on the Inventory page. */
    private static function ordersOf(string $kind)
    {
        return match ($kind) {
            'pending', 'confirmed' => DB::table('orders as o')->where('o.status', $kind)->whereNull('o.stock_out_at')->whereNull('o.stock_released_at'),
            'in_courier' => DB::table('orders as o')->where('o.status', 'shipped')->where('o.is_deleted', 0),
            default => self::awaitingReturn(),
        };
    }

    /** @return list<array<string, mixed>> */
    public static function orders(string $variantId, string $kind): array
    {
        $out = [];
        $rows = self::ordersOf($kind)->join('order_items as oi', 'oi.order_id', '=', 'o.id')->orderByDesc('o.created_at')
            ->get(['o.id', 'o.order_number', 'o.status', 'o.customer_name', 'o.customer_phone', 'o.created_at', 'o.is_deleted',
                'oi.product_id', 'oi.size', 'oi.color', 'oi.quantity']);
        foreach ($rows as $r) {
            if (OrderStock::variantFor($r)?->id !== $variantId) {
                continue;
            }
            $out[$r->id] ??= ['order_id' => $r->id, 'order_number' => $r->order_number, 'status' => $r->status, 'customer_name' => $r->customer_name,
                'customer_phone' => $r->customer_phone, 'created_at' => $r->created_at, 'trashed' => (bool) $r->is_deleted, 'quantity' => 0];
            $out[$r->id]['quantity'] += (int) $r->quantity;
        }

        return array_values($out);
    }

    public static function overview(): array
    {
        $reserved = OrderStock::heldByVariant();
        $perVariant = function ($query): array {
            $out = [];
            foreach ($query->join('order_items as oi', 'oi.order_id', '=', 'o.id')->get(['oi.product_id', 'oi.size', 'oi.color', 'oi.quantity']) as $item) {
                if ($v = OrderStock::variantFor($item)) {
                    $out[$v->id] = ($out[$v->id] ?? 0) + max(0, (int) $item->quantity);
                }
            }

            return $out;
        };
        $pending = $perVariant(self::ordersOf('pending'));
        $courier = $perVariant(self::ordersOf('in_courier'));
        $returning = $perVariant(self::ordersOf('returning'));
        $damaged = DB::table('return_inspections as r')->join('order_items as oi', 'oi.id', '=', 'r.order_item_id')
            ->groupBy('oi.product_id')->selectRaw('oi.product_id, sum(r.damaged_qty) as n')->pluck('n', 'product_id');

        $variants = DB::table('product_variants as pv')->join('products as p', 'p.id', '=', 'pv.product_id')
            ->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')
            ->where('p.is_active', 1)->orderBy('p.name_en')->orderBy('pv.created_at')
            ->get(['pv.id', 'pv.stock', 'p.id as product_id', 'p.name_en', 'p.sku', 'p.cost_price', 's.name as size', 'c.name as color', 'c.hex_code']);

        $returns = self::awaitingReturn()->orderByDesc('o.updated_at')->limit(100)
            ->get(['o.id', 'o.order_number', 'o.customer_name', 'o.customer_phone', 'o.status', 'o.return_status', 'o.updated_at']);
        $items = DB::table('order_items')->whereIn('order_id', $returns->pluck('id'))->get(['order_id', 'product_name', 'quantity'])->groupBy('order_id');

        return [
            'variants' => $variants->map(fn ($v) => [
                'variant_id' => $v->id, 'product_id' => $v->product_id, 'name' => $v->name_en, 'sku' => $v->sku, 'size' => $v->size,
                'color' => $v->color, 'hex' => $v->hex_code, 'cost' => $v->cost_price === null ? null : (float) $v->cost_price,
                'available' => (int) $v->stock, 'reserved' => $reserved[$v->id] ?? 0,
                'pending' => $pending[$v->id] ?? 0, 'confirmed' => ($reserved[$v->id] ?? 0) - ($pending[$v->id] ?? 0), 'on_hand' => (int) $v->stock + ($reserved[$v->id] ?? 0),
                'in_courier' => $courier[$v->id] ?? 0, 'returning' => $returning[$v->id] ?? 0,
                'damaged' => (int) ($damaged[$v->product_id] ?? 0),
            ])->all(),
            'returns' => $returns->map(fn ($o) => (array) $o + ['items' => ($items[$o->id] ?? collect())
                ->map(fn ($i) => ['name' => $i->product_name, 'quantity' => (int) $i->quantity])->values()->all()])->all(),
        ];
    }

    public static function movements(?string $variantId, int $limit = 200): array
    {
        return DB::table('stock_adjustments as a')->leftJoin('products as p', 'p.id', '=', 'a.product_id')
            ->leftJoin('product_variants as pv', 'pv.id', '=', 'a.variant_id')
            ->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')
            ->when($variantId, fn ($q) => $q->where('a.variant_id', $variantId))
            ->orderByDesc('a.created_at')->limit(max(1, min(1000, $limit)))
            ->get(['a.id', 'a.variant_id', 'p.name_en as name', 's.name as size', 'c.name as color', 'a.adjustment', 'a.previous_stock',
                'a.new_stock', 'a.reason', 'a.notes', 'a.created_at'])->map(fn ($r) => (array) $r)->all();
    }

    /**
     * Stock in, stock out or a shelf count, under a row lock so a checkout at the same moment is never overwritten.
     * Quantities are warehouse units. @return array{on_hand: int, change: int}|string the result, or why it was refused
     */
    public static function adjust(string $variantId, string $mode, int $qty, string $reason, ?string $notes, ?string $actorId): array|string
    {
        return DB::transaction(function () use ($variantId, $mode, $qty, $reason, $notes, $actorId) {
            $v = DB::table('product_variants')->where('id', $variantId)->lockForUpdate()->first(['id', 'product_id', 'stock']);
            if (! $v) {
                return 'Variant not found';
            }
            if (! in_array($mode, ['add', 'subtract', 'set'], true) || $qty < 0 || $qty > 1000000 || ($mode !== 'set' && $qty === 0)) {
                return 'Enter a valid quantity';
            }
            $reserved = OrderStock::heldByVariant()[$v->id] ?? 0;
            $before = (int) $v->stock + $reserved;
            $after = match ($mode) {
                'add' => $before + $qty, 'subtract' => $before - $qty, default => $qty,
            };
            if ($after < 0) {
                return "Only {$before} in stock";
            }
            DB::table('product_variants')->where('id', $v->id)->update(['stock' => $after - $reserved]);
            self::log($v->id, $v->product_id, $before, $after, $reason !== '' ? $reason : 'correction', $notes, $actorId);
            WriteHooks::afterWrite('product_variants');

            return ['on_hand' => $after, 'change' => $after - $before];
        });
    }

    public static function log(string $variantId, ?string $productId, int $before, int $after, string $reason, ?string $notes, ?string $actorId): void
    {
        DB::table('stock_adjustments')->insert(['id' => (string) Str::uuid(), 'variant_id' => $variantId, 'product_id' => $productId,
            'previous_stock' => $before, 'new_stock' => $after, 'adjustment' => $after - $before, 'reason' => $reason,
            'notes' => $notes === null || $notes === '' ? null : mb_substr($notes, 0, 500), 'adjusted_by' => $actorId,
            'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
    }
}
