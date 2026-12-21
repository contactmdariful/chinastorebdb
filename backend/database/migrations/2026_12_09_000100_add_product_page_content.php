<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Product page content (local to this install, not in Supabase):
 * - products.highlights: short benefit lines shown right under the first screen (admin-editable list).
 * - product_reviews.district / image_url: where the buyer lives and a photo they sent (admin adds reviews too).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'highlights')) {
                $table->json('highlights')->nullable();
            }
        });
        Schema::table('product_reviews', function (Blueprint $table) {
            if (! Schema::hasColumn('product_reviews', 'district')) {
                $table->string('district', 100)->nullable();
            }
            if (! Schema::hasColumn('product_reviews', 'image_url')) {
                $table->text('image_url')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', fn (Blueprint $table) => $table->dropColumn('highlights'));
        Schema::table('product_reviews', fn (Blueprint $table) => $table->dropColumn(['district', 'image_url']));
    }
};
