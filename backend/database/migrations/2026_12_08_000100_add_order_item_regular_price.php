<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * order_items.regular_price: the product's regular (compare) price when the order was placed, so the invoice can
 * show regular price, offer price and the saving even if the product price changes later. Null = no offer.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('order_items', 'regular_price')) {
            Schema::table('order_items', fn (Blueprint $t) => $t->decimal('regular_price', 12, 2)->nullable()->after('product_price'));
        }
        // Existing orders: today's regular price where it is above what the customer paid.
        DB::statement('update order_items oi join products p on p.id = oi.product_id
            set oi.regular_price = p.compare_price
            where oi.regular_price is null and p.compare_price is not null and p.compare_price > oi.product_price');
    }

    public function down(): void
    {
        if (Schema::hasColumn('order_items', 'regular_price')) {
            Schema::table('order_items', fn (Blueprint $t) => $t->dropColumn('regular_price'));
        }
    }
};
