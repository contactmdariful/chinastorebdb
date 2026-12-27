<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Variant-level money and weight, so a product can sell packs at their own price
 * (1 kg / 500 g / 250 g) or shoes/clothes at a price per size. Every column is nullable:
 * NULL means "same as the product", which is how every existing variant keeps working.
 *
 * Packs are ordinary rows of `sizes` ("500 g"): stock, invoices, couriers and tracking already
 * read size by name, so nothing downstream changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_variants', function (Blueprint $table) {
            if (! Schema::hasColumn('product_variants', 'price')) {
                $table->decimal('price', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('product_variants', 'compare_price')) {
                $table->decimal('compare_price', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('product_variants', 'weight_g')) {
                $table->unsignedInteger('weight_g')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('product_variants', function (Blueprint $table) {
            $table->dropColumn(['price', 'compare_price', 'weight_g']);
        });
    }
};
