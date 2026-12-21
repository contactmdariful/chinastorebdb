<?php

namespace App\Support\Finance;

use Illuminate\Support\Facades\DB;

/**
 * One place for order money, used by the dashboard, Accounting and Reports alike.
 *
 * Earned only when delivered: revenue and profit count delivered / partly delivered orders by delivered_at.
 * Per order:
 *   sales           = total − customer shipping (products after discount)
 *   customer ship   = shipping_cost the customer paid (0 for free delivery)
 *   goods cost      = Σ item cost_price × qty     (snapshot at sale)
 *   extra cost      = Σ item extra_cost × qty     (packaging etc., snapshot at sale)
 *   courier charge  = actual (courier message / statement / staff) else the estimate for the zone
 *   COD charge      = actual else cod % of the cash collected
 *   profit          = sales + customer ship − goods − extra − courier − COD
 * Returned parcels: no sales, goods go back to stock; the courier charge (same as delivery) and extra cost are a loss.
 * Partly delivered: collected cash (when known) is the income; goods cost is counted in full.
 */
final class OrderFinance
{
    public const CONFIG_KEY = 'finance_config';

    public const DEFAULTS = ['cod_fee_percent' => 1.0, 'estimate_inside_dhaka' => 155.0, 'estimate_outside_dhaka' => 175.0];

    public static function config(): array
    {
        $raw = DB::table('site_settings')->where('key', self::CONFIG_KEY)->value('value');
        $v = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
        $out = self::DEFAULTS;
        foreach (self::DEFAULTS as $k => $d) {
            if (isset($v[$k]) && is_numeric($v[$k]) && (float) $v[$k] >= 0) {
                $out[$k] = (float) $v[$k];
            }
        }

        return $out;
    }

    /** Money rows for orders matching $scope (a query callback on `orders as o`). */
    public static function rows(callable $scope): array
    {
        $cfg = self::config();
        $q = DB::table('orders as o')
            ->leftJoinSub(DB::table('order_items as oi')->leftJoin('return_inspections as ri', 'ri.order_item_id', '=', 'oi.id')
                // Units that came back good and went back on the shelf are not a goods cost (a partial delivery keeps only what stayed).
                ->selectRaw('oi.order_id, sum(coalesce(oi.cost_price,0) * greatest(0, oi.quantity - case when ri.restocked then coalesce(ri.good_qty,0) else 0 end)) goods,
                sum(coalesce(oi.extra_cost,0) * greatest(0, oi.quantity - case when ri.restocked then coalesce(ri.good_qty,0) else 0 end)) extra,
                sum(oi.cost_price is null) missing_cost')->groupBy('oi.order_id'), 'i', 'i.order_id', '=', 'o.id')
            ->where('o.is_deleted', false);
        $scope($q);
        $list = $q->get(['o.id', 'o.order_number', 'o.status', 'o.total', 'o.shipping_cost', 'o.shipping_zone', 'o.created_at', 'o.delivered_at',
            'o.courier_charge', 'o.cod_charge', 'o.cod_collected', 'o.courier_charge_source', 'o.consignment_id', 'o.advance_payment_amount',
            'o.advance_payment_status', 'i.goods', 'i.extra', 'i.missing_cost']);

        return $list->map(fn ($o) => self::compute((array) $o, $cfg))->all();
    }

    public static function compute(array $o, array $cfg): array
    {
        $r = fn ($v) => round((float) $v, 2);
        $status = $o['status'];
        $ship = (float) ($o['shipping_cost'] ?? 0);
        $total = (float) ($o['total'] ?? 0);
        $outside = ($o['shipping_zone'] ?? '') !== 'inside_dhaka';
        $courierKnown = $o['courier_charge'] !== null;
        $courier = $courierKnown ? (float) $o['courier_charge'] : ($outside ? $cfg['estimate_outside_dhaka'] : $cfg['estimate_inside_dhaka']);
        $advancePaid = ($o['advance_payment_status'] ?? null) === 'paid' ? (float) ($o['advance_payment_amount'] ?? 0) : 0.0;
        $goods = (float) ($o['goods'] ?? 0);
        $extra = (float) ($o['extra'] ?? 0);

        $delivered = $status === 'delivered';
        $partial = $status === 'partial_delivered';
        $returned = $status === 'returned';

        if ($delivered || $partial) {
            $income = $partial && $o['cod_collected'] !== null ? (float) $o['cod_collected'] + $advancePaid : $total;
            $customerShip = min($ship, $income);
            $sales = $income - $customerShip;
            $cash = $o['cod_collected'] !== null ? (float) $o['cod_collected'] : max(0.0, $income - $advancePaid);
            // Steadfast takes its fee on the cash left after the delivery charge.
            $cod = $o['cod_charge'] !== null ? (float) $o['cod_charge'] : round(max(0.0, $cash - $courier) * $cfg['cod_fee_percent'] / 100, 2);
            $profit = $sales + $customerShip - $goods - $extra - $courier - $cod;
            $kind = 'earned';
        } elseif ($returned) {
            [$sales, $customerShip, $goods, $cod] = [0.0, 0.0, 0.0, (float) ($o['cod_charge'] ?? 0)];
            $profit = -($courier + $extra + $cod);
            $kind = 'returned';
        } else {
            $sales = $total - $ship;
            $customerShip = $ship;
            $kind = in_array($status, ['confirmed', 'shipped'], true) ? 'pipeline' : 'other';
            // On the way: what it should earn once delivered (not counted in any total).
            $cash = max(0.0, $total - $advancePaid);
            $cod = $kind === 'pipeline' ? round(max(0.0, $cash - $courier) * $cfg['cod_fee_percent'] / 100, 2) : 0.0;
            $profit = $kind === 'pipeline' ? $sales + $customerShip - $goods - $extra - $courier - $cod : null;
        }

        return [
            'id' => $o['id'], 'order_number' => $o['order_number'], 'status' => $status, 'kind' => $kind,
            'created_at' => $o['created_at'], 'delivered_at' => $o['delivered_at'],
            'sales' => $r($sales), 'customer_shipping' => $r($customerShip), 'goods_cost' => $r($goods), 'extra_cost' => $r($extra),
            'courier_charge' => $kind === 'other' ? null : $r($courier),
            'courier_charge_known' => $courierKnown, 'courier_charge_source' => $o['courier_charge_source'],
            'cod_charge' => $r($cod), 'delivery_gap' => $kind === 'earned' || $kind === 'pipeline' ? $r($courier - $customerShip) : null,
            'expected' => $kind === 'pipeline',
            'profit' => $profit === null ? null : $r($profit), 'missing_cost' => (int) ($o['missing_cost'] ?? 0) > 0,
            'total' => $r($total),
        ];
    }

    /** Totals for a Dhaka-day range [from, to] (YYYY-MM-DD). */
    public static function report(string $from, string $to, bool $withOrders = false): array
    {
        $start = \Carbon\CarbonImmutable::parse("$from 00:00:00", 'Asia/Dhaka')->utc()->format('Y-m-d H:i:s.u');
        $end = \Carbon\CarbonImmutable::parse("$to 23:59:59.999999", 'Asia/Dhaka')->utc()->format('Y-m-d H:i:s.u');

        // Delivery day; an order that somehow has no delivered_at (e.g. copied in by an import) falls back to its last update.
        $earned = self::rows(fn ($q) => $q->whereIn('o.status', ['delivered', 'partial_delivered'])
            ->whereRaw('coalesce(o.delivered_at, o.updated_at) between ? and ?', [$start, $end]));
        // Returns are counted on the day they were last updated (when the parcel came back).
        $returned = self::rows(fn ($q) => $q->where('o.status', 'returned')->whereBetween('o.updated_at', [$start, $end]));
        $pipeline = self::rows(fn ($q) => $q->whereIn('o.status', ['confirmed', 'shipped']));

        $sum = fn (array $rows, string $k) => round(array_sum(array_map(fn ($r) => (float) ($r[$k] ?? 0), $rows)), 2);
        $goodsSold = $sum($earned, 'goods_cost');
        $sales = $sum($earned, 'sales');
        $customerShip = $sum($earned, 'customer_shipping');
        $courier = $sum($earned, 'courier_charge');
        $orderProfit = $sum($earned, 'profit');
        $returnLoss = $sum($returned, 'profit');

        $income = (float) DB::table('incomes')->whereBetween('income_date', [$from, $to])->sum('amount');
        $expenses = DB::table('expenses as e')->leftJoin('expense_categories as c', 'c.id', '=', 'e.category_id')
            ->whereBetween('e.expense_date', [$from, $to])->groupBy('c.name_en')->selectRaw('coalesce(c.name_en, ?) category, sum(e.amount) amount', ['Uncategorized'])->get();
        $expenseTotal = round((float) $expenses->sum('amount'), 2);

        $out = [
            'from' => $from, 'to' => $to,
            'delivered_orders' => count($earned),
            'sales' => $sales,
            'customer_shipping' => $customerShip,
            'revenue' => round($sales + $customerShip, 2),
            'goods_cost' => $goodsSold,
            'extra_cost' => $sum($earned, 'extra_cost'),
            'courier_charge' => $courier,
            'delivery_gap' => round($courier - $customerShip, 2),
            'cod_charge' => $sum($earned, 'cod_charge'),
            'order_profit' => $orderProfit,
            'returned_orders' => count($returned),
            'return_loss' => $returnLoss,
            'other_income' => round($income, 2),
            'expenses' => $expenseTotal,
            'expenses_by_category' => $expenses->map(fn ($e) => ['category' => $e->category, 'amount' => round((float) $e->amount, 2)])->values()->all(),
            'net_profit' => round($orderProfit + $returnLoss + $income - $expenseTotal, 2),
            'estimated_courier_orders' => count(array_filter([...$earned, ...$returned], fn ($r) => ! $r['courier_charge_known'])),
            'missing_cost_orders' => count(array_filter($earned, fn ($r) => $r['missing_cost'])),
            'pipeline_orders' => count($pipeline),
            'pipeline_value' => $sum($pipeline, 'total'),
            'config' => self::config(),
        ];
        if ($withOrders) {
            $out['orders'] = array_values([...$earned, ...$returned]);
        }

        return $out;
    }
}
