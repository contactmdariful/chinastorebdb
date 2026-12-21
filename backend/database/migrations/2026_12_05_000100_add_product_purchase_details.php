<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Product page trust details, edited per product in Admin → Products:
 * - offer_ends_at: a real end time for the price offer (the page shows "limited offer" + countdown only then);
 * - warranty_text / warranty_terms: the warranty promise and its conditions;
 * - faqs: [{q, a}] questions shown on the product page (and as FAQ structured data).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'offer_ends_at')) {
                $table->dateTime('offer_ends_at', 6)->nullable();
            }
            if (! Schema::hasColumn('products', 'warranty_text')) {
                $table->string('warranty_text', 200)->nullable();
            }
            if (! Schema::hasColumn('products', 'warranty_terms')) {
                $table->text('warranty_terms')->nullable();
            }
            if (! Schema::hasColumn('products', 'faqs')) {
                $table->json('faqs')->nullable();
            }
        });
        // Reviews: "verified buyer" when the phone given with the review has a delivered order of the product.
        Schema::table('product_reviews', function (Blueprint $table) {
            if (! Schema::hasColumn('product_reviews', 'is_verified')) {
                $table->boolean('is_verified')->default(false);
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['offer_ends_at', 'warranty_text', 'warranty_terms', 'faqs']);
        });
        Schema::table('product_reviews', function (Blueprint $table) {
            $table->dropColumn('is_verified');
        });
    }
};
