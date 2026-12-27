<?php

namespace App\Support\Purchasing;

use App\Support\Orders\Inventory;
use App\Support\Orders\OrderStock;
use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Suppliers, purchase orders and what is owed. Receiving an order (once, whole) puts the goods into stock and
 * moves the product's average buying price: (units in stock x current price + units received x landed price) divided
 * by both, where landed price = unit price + the order's extra costs (freight etc.) shared by item value. Units already
 * sold keep the price they were sold at (orders snapshot it), so only what is still unsold counts in the average.
 */
final class Purchasing
{
    public static function fail(string $message): never
    {
        throw new \InvalidArgumentException($message);
    }

    private static function now(): string
    {
        return now('UTC')->format('Y-m-d H:i:s.u');
    }

    private static function money(mixed $v, string $label, bool $allowZero = true): float
    {
        if (! is_numeric($v) || (float) $v < 0 || (float) $v > 10_000_000 || (! $allowZero && (float) $v <= 0)) {
            self::fail("$label is not a valid amount");
        }

        return round((float) $v, 2);
    }

    private static function date(mixed $v, string $label, bool $required = true): ?string
    {
        if ($v === null || $v === '') {
            $required && self::fail("$label is required");

            return null;
        }
        if (! is_string($v) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) || ! checkdate((int) substr($v, 5, 2), (int) substr($v, 8, 2), (int) substr($v, 0, 4))) {
            self::fail("$label is not a valid date");
        }

        return $v;
    }

    // ---- suppliers --------------------------------------------------------------------------------------------------

    public static function saveSupplier(array $in): array
    {
        $name = trim((string) ($in['name'] ?? ''));
        if ($name === '' || mb_strlen($name) > 190) {
            self::fail('Supplier name is required');
        }
        $row = ['name' => $name, 'phone' => self::text($in['phone'] ?? null, 50), 'address' => self::text($in['address'] ?? null, 1000),
            'note' => self::text($in['note'] ?? null, 2000), 'is_active' => ($in['is_active'] ?? true) !== false, 'updated_at' => self::now()];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            if (! Str::isUuid($id) || ! DB::table('suppliers')->where('id', $id)->update($row) && ! DB::table('suppliers')->where('id', $id)->exists()) {
                self::fail('Unknown supplier');
            }
        } else {
            $id = (string) Str::uuid();
            DB::table('suppliers')->insert(['id' => $id, 'created_at' => self::now()] + $row);
        }

        return ['id' => $id];
    }

    private static function text(mixed $v, int $max): ?string
    {
        $v = is_string($v) ? trim($v) : '';

        return $v === '' ? null : mb_substr($v, 0, $max);
    }

    // ---- purchase orders --------------------------------------------------------------------------------------------

    /** Items checked against the catalogue: [{product_id, variant_id|null, qty, unit_cost}]. */
    private static function cleanItems(mixed $items): array
    {
        if (! is_array($items) || $items === [] || count($items) > 50) {
            self::fail('Add 1 to 50 items');
        }
        $out = [];
        $seen = [];
        foreach ($items as $i) {
            $i = is_array($i) ? $i : [];
            $pid = (string) ($i['product_id'] ?? '');
            $vid = ($i['variant_id'] ?? null) ?: null;
            $qty = $i['qty'] ?? null;
            if (! Str::isUuid($pid) || ! DB::table('products')->where('id', $pid)->exists()) {
                self::fail('One of the products does not exist');
            }
            if ($vid !== null && (! Str::isUuid((string) $vid) || ! DB::table('product_variants')->where('id', $vid)->where('product_id', $pid)->exists())) {
                self::fail('One of the variants does not belong to its product');
            }
            if (! is_numeric($qty) || (int) $qty != $qty || (int) $qty < 1 || (int) $qty > 100000) {
                self::fail('Quantity must be a whole number from 1 to 100000');
            }
            if (isset($seen[$pid.'|'.$vid])) {
                self::fail('A product is listed twice: put it on one line');
            }
            $seen[$pid.'|'.$vid] = true;
            $out[] = ['product_id' => $pid, 'variant_id' => $vid, 'qty' => (int) $qty, 'unit_cost' => self::money($i['unit_cost'] ?? null, 'Unit cost')];
        }

        return $out;
    }

    public static function savePurchase(array $in, ?string $userId): array
    {
        $id = (string) ($in['id'] ?? '');
        $supplier = (string) ($in['supplier_id'] ?? '');
        if (! Str::isUuid($supplier) || ! DB::table('suppliers')->where('id', $supplier)->exists()) {
            self::fail('Choose a supplier');
        }
        $items = self::cleanItems($in['items'] ?? null);
        $row = ['supplier_id' => $supplier, 'ordered_at' => self::date($in['ordered_at'] ?? null, 'Order date'),
            'expected_at' => self::date($in['expected_at'] ?? null, 'Expected date', false), 'extra_cost' => self::money($in['extra_cost'] ?? 0, 'Extra cost'),
            'note' => self::text($in['note'] ?? null, 2000), 'updated_at' => self::now()];

        return DB::transaction(function () use ($id, $row, $items, $userId) {
            if ($id !== '') {
                $po = Str::isUuid($id) ? DB::table('purchase_orders')->where('id', $id)->lockForUpdate()->first() : null;
                if (! $po) {
                    self::fail('Unknown purchase order');
                }
                if ($po->status !== 'ordered') {
                    self::fail('Only an order that has not been received or cancelled can be changed');
                }
                DB::table('purchase_orders')->where('id', $id)->update($row);
                DB::table('purchase_items')->where('purchase_id', $id)->delete();
                $number = (int) $po->po_number;
            } else {
                $id = (string) Str::uuid();
                $number = (int) DB::table('purchase_orders')->lockForUpdate()->max('po_number') + 1;
                DB::table('purchase_orders')->insert(['id' => $id, 'po_number' => $number, 'status' => 'ordered', 'created_by' => $userId, 'created_at' => self::now()] + $row);
            }
            foreach ($items as $i) {
                DB::table('purchase_items')->insert(['id' => (string) Str::uuid(), 'purchase_id' => $id] + $i);
            }

            return ['id' => $id, 'po_number' => $number];
        });
    }

    public static function cancel(string $id): void
    {
        DB::transaction(function () use ($id) {
            $po = Str::isUuid($id) ? DB::table('purchase_orders')->where('id', $id)->lockForUpdate()->first() : null;
            if (! $po) {
                self::fail('Unknown purchase order');
            }
            if ($po->status !== 'ordered') {
                self::fail('Only an order that has not been received can be cancelled');
            }
            DB::table('purchase_orders')->where('id', $id)->update(['status' => 'cancelled', 'updated_at' => self::now()]);
        });
    }

    /** Receives the whole order: stock up, average cost moved, history kept on the items. Once only. */
    public static function receive(string $id, ?string $userId): array
    {
        return DB::transaction(function () use ($id, $userId) {
            $po = Str::isUuid($id) ? DB::table('purchase_orders')->where('id', $id)->lockForUpdate()->first() : null;
            if (! $po) {
                self::fail('Unknown purchase order');
            }
            if ($po->status !== 'ordered') {
                self::fail($po->status === 'received' ? 'This order was already received' : 'A cancelled order cannot be received');
            }
            $items = DB::table('purchase_items')->where('purchase_id', $id)->get();
            $value = $items->sum(fn ($i) => (float) $i->unit_cost * (int) $i->qty);
            $extra = (float) $po->extra_cost;
            $moved = [];
            foreach ($items as $i) {
                $share = $value > 0 ? $extra * ((float) $i->unit_cost * (int) $i->qty) / $value : $extra / max(1, $items->count());
                $landed = round((float) $i->unit_cost + $share / (int) $i->qty, 2);
                $variant = DB::table('product_variants')->where('product_id', $i->product_id)
                    ->when($i->variant_id, fn ($q) => $q->where('id', $i->variant_id))->orderBy('created_at')->lockForUpdate()->first(['id', 'stock']);
                if (! $variant) {
                    self::fail('A product on this order has no stock record (no variant): add one first');
                }
                // Average over what is still unsold (all variants of the product) and what arrives now.
                $product = DB::table('products')->where('id', $i->product_id)->lockForUpdate()->first(['id', 'cost_price']);
                $onHand = (int) DB::table('product_variants')->where('product_id', $i->product_id)->sum('stock');
                $prev = $product->cost_price === null ? null : (float) $product->cost_price;
                $new = $prev === null || $onHand <= 0 ? $landed : round(($onHand * $prev + (int) $i->qty * $landed) / ($onHand + (int) $i->qty), 2);
                // Same as a manual stock "add": history is in on-hand units (sellable stock plus what orders are holding).
                $held = OrderStock::heldByVariant()[$variant->id] ?? 0;
                Inventory::log($variant->id, $i->product_id, (int) $variant->stock + $held, (int) $variant->stock + $held + (int) $i->qty, 'purchase_received', 'PO #'.$po->po_number, $userId);
                DB::table('product_variants')->where('id', $variant->id)->update(['stock' => (int) $variant->stock + (int) $i->qty]);
                WriteHooks::afterWrite('product_variants');
                DB::table('products')->where('id', $i->product_id)->update(['cost_price' => $new]);
                DB::table('purchase_items')->where('id', $i->id)->update(['landed_unit_cost' => $landed, 'prev_avg_cost' => $prev, 'new_avg_cost' => $new]);
                $moved[] = ['product_id' => $i->product_id, 'qty' => (int) $i->qty, 'landed' => $landed, 'avg' => $new];
            }
            DB::table('purchase_orders')->where('id', $id)->update(['status' => 'received', 'received_at' => self::now(), 'updated_at' => self::now()]);

            return ['po_number' => (int) $po->po_number, 'items' => $moved];
        });
    }

    // ---- payments ---------------------------------------------------------------------------------------------------

    public static function addPayment(array $in, ?string $userId): array
    {
        $supplier = (string) ($in['supplier_id'] ?? '');
        if (! Str::isUuid($supplier) || ! DB::table('suppliers')->where('id', $supplier)->exists()) {
            self::fail('Choose a supplier');
        }
        $po = ($in['purchase_id'] ?? null) ?: null;
        if ($po !== null && (! Str::isUuid((string) $po) || ! DB::table('purchase_orders')->where('id', $po)->where('supplier_id', $supplier)->exists())) {
            self::fail('That order does not belong to this supplier');
        }
        $id = (string) Str::uuid();
        DB::table('supplier_payments')->insert(['id' => $id, 'supplier_id' => $supplier, 'purchase_id' => $po, 'amount' => self::money($in['amount'] ?? null, 'Amount', false),
            'paid_at' => self::date($in['paid_at'] ?? now('Asia/Dhaka')->format('Y-m-d'), 'Payment date'), 'method' => self::text($in['method'] ?? null, 32),
            'note' => self::text($in['note'] ?? null, 500), 'created_by' => $userId, 'created_at' => self::now()]);

        return ['id' => $id];
    }

    // ---- reading ----------------------------------------------------------------------------------------------------

    private static function poTotals(): array
    {
        $totals = [];
        foreach (DB::table('purchase_orders as p')->leftJoin('purchase_items as i', 'i.purchase_id', '=', 'p.id')->groupBy('p.id', 'p.extra_cost')
            ->selectRaw('p.id, p.extra_cost, coalesce(sum(i.unit_cost * i.qty), 0) as goods, coalesce(sum(i.qty), 0) as units')->get() as $r) {
            $totals[$r->id] = ['goods' => round((float) $r->goods, 2), 'extra' => round((float) $r->extra_cost, 2), 'total' => round((float) $r->goods + (float) $r->extra_cost, 2), 'units' => (int) $r->units];
        }

        return $totals;
    }

    /** Suppliers with what is owed, and the latest purchase orders. */
    public static function overview(): array
    {
        $totals = self::poTotals();
        $paidByPo = DB::table('supplier_payments')->whereNotNull('purchase_id')->groupBy('purchase_id')->selectRaw('purchase_id, sum(amount) a')->pluck('a', 'purchase_id')->all();
        $paidBySupplier = DB::table('supplier_payments')->groupBy('supplier_id')->selectRaw('supplier_id, sum(amount) a')->pluck('a', 'supplier_id')->all();
        $pos = DB::table('purchase_orders as p')->join('suppliers as s', 's.id', '=', 'p.supplier_id')->orderByDesc('p.po_number')->limit(300)
            ->get(['p.id', 'p.po_number', 'p.supplier_id', 's.name as supplier_name', 'p.status', 'p.ordered_at', 'p.expected_at', 'p.received_at', 'p.note']);
        $today = now('Asia/Dhaka')->format('Y-m-d');
        $list = $pos->map(fn ($p) => ['id' => $p->id, 'po_number' => (int) $p->po_number, 'supplier_id' => $p->supplier_id, 'supplier_name' => $p->supplier_name, 'status' => $p->status,
            'ordered_at' => $p->ordered_at, 'expected_at' => $p->expected_at, 'received_at' => $p->received_at, 'note' => $p->note,
            'total' => $totals[$p->id]['total'] ?? 0, 'units' => $totals[$p->id]['units'] ?? 0, 'paid' => round((float) ($paidByPo[$p->id] ?? 0), 2),
            'late' => $p->status === 'ordered' && $p->expected_at !== null && $p->expected_at < $today])->all();

        $owed = [];
        foreach (DB::table('purchase_orders')->where('status', 'received')->get(['id', 'supplier_id']) as $p) {
            $owed[$p->supplier_id] = ($owed[$p->supplier_id] ?? 0) + ($totals[$p->id]['total'] ?? 0);
        }
        $suppliers = DB::table('suppliers')->orderBy('name')->get()->map(fn ($s) => ['id' => $s->id, 'name' => $s->name, 'phone' => $s->phone, 'address' => $s->address, 'note' => $s->note,
            'is_active' => (bool) $s->is_active, 'received_total' => round($owed[$s->id] ?? 0, 2), 'paid_total' => round((float) ($paidBySupplier[$s->id] ?? 0), 2),
            'due' => round(($owed[$s->id] ?? 0) - (float) ($paidBySupplier[$s->id] ?? 0), 2)])->all();

        return ['suppliers' => $suppliers, 'orders' => $list, 'due_total' => round(array_sum(array_map(fn ($s) => max(0, $s['due']), $suppliers)), 2)];
    }

    public static function purchase(string $id): ?array
    {
        $po = Str::isUuid($id) ? DB::table('purchase_orders')->where('id', $id)->first() : null;
        if (! $po) {
            return null;
        }
        $items = DB::table('purchase_items as i')->join('products as p', 'p.id', '=', 'i.product_id')->where('i.purchase_id', $id)->orderBy('p.name_en')
            ->get(['i.id', 'i.product_id', 'p.name_en as product_name', 'i.variant_id', 'i.qty', 'i.unit_cost', 'i.landed_unit_cost', 'i.prev_avg_cost', 'i.new_avg_cost'])
            ->map(fn ($i) => (array) $i)->all();
        $payments = DB::table('supplier_payments')->where('purchase_id', $id)->orderByDesc('paid_at')->get(['id', 'amount', 'paid_at', 'method', 'note'])->map(fn ($p) => (array) $p)->all();
        $t = self::poTotals()[$id] ?? ['goods' => 0, 'extra' => 0, 'total' => 0];

        return ['id' => $po->id, 'po_number' => (int) $po->po_number, 'supplier_id' => $po->supplier_id, 'status' => $po->status, 'ordered_at' => $po->ordered_at,
            'expected_at' => $po->expected_at, 'received_at' => $po->received_at, 'extra_cost' => (float) $po->extra_cost, 'note' => $po->note,
            'items' => $items, 'payments' => $payments, 'goods' => $t['goods'], 'total' => $t['total'], 'paid' => round(array_sum(array_map(fn ($p) => (float) $p['amount'], $payments)), 2)];
    }
}
