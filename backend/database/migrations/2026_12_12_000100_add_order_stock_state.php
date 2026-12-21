<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Stock leaves the warehouse when the courier picks the parcel up, not when the order is placed (local only).
 *
 * An order still takes its quantity off product_variants.stock when it is placed (stock = what can still be sold),
 * and that quantity is "held" for the order until one of:
 *   orders.stock_out_at       the parcel went out (Shipped / Partial / Delivered / Returned): it is no longer on the shelf;
 *   orders.stock_released_at  cancelled or deleted before it went out: the held quantity went back to stock.
 * Held quantities + stock = what is physically in the warehouse.
 *
 * Existing orders: everything that already went out is marked out. Cancelled orders are marked out when they had
 * reached Shipped, otherwise released WITHOUT changing stock (until now a cancel never gave stock back, and staff
 * have corrected stock by hand since, so adding it back now would count it twice).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'stock_out_at')) {
                $table->dateTime('stock_out_at', 6)->nullable();
            }
            if (! Schema::hasColumn('orders', 'stock_released_at')) {
                $table->dateTime('stock_released_at', 6)->nullable();
            }
        });

        $now = now('UTC')->format('Y-m-d H:i:s.u');
        $wentOut = fn ($q) => $q->select(DB::raw(1))->from('order_events as e')->whereColumn('e.order_id', 'orders.id')
            ->where('e.field', 'status')->whereIn('e.new_value', ['shipped', 'partial_delivered', 'delivered', 'returned']);

        DB::table('orders')->whereNull('stock_out_at')->whereNull('stock_released_at')
            ->whereIn('status', ['shipped', 'partial_delivered', 'delivered', 'returned'])
            ->update(['stock_out_at' => DB::raw('updated_at')]);
        DB::table('orders')->whereNull('stock_out_at')->whereNull('stock_released_at')
            ->where('status', 'cancelled')->whereExists($wentOut)
            ->update(['stock_out_at' => DB::raw('updated_at')]);
        DB::table('orders')->whereNull('stock_out_at')->whereNull('stock_released_at')
            ->where('status', 'cancelled')
            ->update(['stock_released_at' => $now]);
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->dropColumn(['stock_out_at', 'stock_released_at']));
    }
};
