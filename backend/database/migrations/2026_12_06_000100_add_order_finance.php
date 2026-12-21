<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Real profit per order:
 * - orders.delivered_at: when the order became delivered / partly delivered (earnings are counted from then);
 * - orders.courier_charge / cod_charge / cod_collected: what the courier actually charged and collected,
 *   from the courier's delivery message, its payment statement, or typed in by staff (courier_charge_source);
 * - orders.courier_payment_ref / courier_paid_at: the courier payment that settled the parcel;
 * - products.extra_cost + order_items.extra_cost: packaging and other cost per piece (snapshot at sale).
 * Also fills order_items.cost_price where it was never saved (owner approved, 1 Dec 2026) and delivered_at
 * for orders that are already delivered (from the first "delivered" order event, else last update).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            if (! Schema::hasColumn('orders', 'delivered_at')) {
                $t->dateTime('delivered_at', 6)->nullable()->index();
            }
            if (! Schema::hasColumn('orders', 'courier_charge')) {
                $t->decimal('courier_charge', 12, 2)->nullable();
                $t->decimal('cod_charge', 12, 2)->nullable();
                $t->decimal('cod_collected', 12, 2)->nullable();
                $t->string('courier_charge_source', 20)->nullable();
                $t->string('courier_payment_ref', 60)->nullable();
                $t->dateTime('courier_paid_at', 6)->nullable();
            }
        });
        Schema::table('products', function (Blueprint $t) {
            if (! Schema::hasColumn('products', 'extra_cost')) {
                $t->decimal('extra_cost', 12, 2)->nullable();
            }
        });
        Schema::table('order_items', function (Blueprint $t) {
            if (! Schema::hasColumn('order_items', 'extra_cost')) {
                $t->decimal('extra_cost', 12, 2)->nullable();
            }
        });

        // Item cost never saved → the product's current cost.
        DB::statement('update order_items oi join products p on p.id = oi.product_id
            set oi.cost_price = p.cost_price where oi.cost_price is null and p.cost_price is not null');

        // delivered_at for orders already delivered.
        DB::statement("update orders o set o.delivered_at = coalesce(
              (select min(e.created_at) from order_events e where e.order_id = o.id and e.field = 'status' and e.new_value in ('delivered','partial_delivered')),
              o.updated_at)
            where o.status in ('delivered','partial_delivered') and o.delivered_at is null");
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->dropColumn(['delivered_at', 'courier_charge', 'cod_charge', 'cod_collected', 'courier_charge_source', 'courier_payment_ref', 'courier_paid_at']);
        });
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('extra_cost'));
        Schema::table('order_items', fn (Blueprint $t) => $t->dropColumn('extra_cost'));
    }
};
