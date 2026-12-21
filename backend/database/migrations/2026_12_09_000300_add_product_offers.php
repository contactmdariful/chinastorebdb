<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Local only (not in Supabase):
 * - products.quantity_tiers: "buy 2 or more, each costs X", e.g. [{"qty":2,"price":2799}];
 * - products.cross_sell_ids: products shown as "এর সাথে নিতে পারেন" on this product's page and after ordering it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'quantity_tiers')) {
                $table->json('quantity_tiers')->nullable();
            }
            if (! Schema::hasColumn('products', 'cross_sell_ids')) {
                $table->json('cross_sell_ids')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', fn (Blueprint $table) => $table->dropColumn(['quantity_tiers', 'cross_sell_ids']));
    }
};
