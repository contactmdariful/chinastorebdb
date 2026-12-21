<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Catalog: brands, categories, colors, sizes, products and their relations.
 * Same table/column names as Supabase. Unindexed Postgres `text` stays TEXT (lossless);
 * indexed/unique text becomes VARCHAR, and the import verifier rejects any value that would not fit.
 * Money is DECIMAL(12,2); times are UTC DATETIME(6).
 * products.cost_price is staff-only: never expose it from public API resources.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('brands', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('slug')->unique();
            $table->text('logo_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name_en');
            $table->string('slug')->unique();
            $table->string('type', 50)->default('product_type');
            $table->uuid('parent_id')->nullable()->index();
            $table->text('image_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('seo_title')->nullable();
            $table->text('seo_description')->nullable();
            $table->text('short_description')->nullable();
            $table->index(['is_active', 'sort_order']);
            $table->foreign('parent_id')->references('id')->on('categories')->nullOnDelete();
        });

        Schema::create('colors', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('hex_code', 32)->default('#000000');
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('sizes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name_en');
            $table->string('slug')->unique();
            $table->longText('description_en')->nullable();
            $table->decimal('price', 12, 2)->default(0);
            $table->decimal('cost_price', 12, 2)->nullable();
            $table->decimal('compare_price', 12, 2)->nullable();
            $table->text('sku')->nullable();
            $table->text('video_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_featured')->default(false);
            $table->foreignUuid('brand_id')->nullable()->index()->constrained('brands')->nullOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->boolean('free_shipping')->default(false);
            $table->text('short_description')->nullable();
            $table->longText('description_html')->nullable();
            $table->index(['is_active', 'created_at']);
            $table->index(['is_active', 'is_featured', 'created_at']);
        });

        Schema::create('product_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->index()->constrained('products')->cascadeOnDelete();
            $table->foreignUuid('category_id')->index()->constrained('categories')->cascadeOnDelete();
            $table->unique(['product_id', 'category_id']);
        });

        Schema::create('product_images', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->constrained('products')->cascadeOnDelete();
            $table->text('image_url');
            $table->text('alt_text')->nullable();
            $table->integer('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['product_id', 'sort_order']);
        });

        Schema::create('product_variants', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->index()->constrained('products')->cascadeOnDelete();
            $table->foreignUuid('size_id')->nullable()->index()->constrained('sizes')->nullOnDelete();
            $table->foreignUuid('color_id')->nullable()->index()->constrained('colors')->nullOnDelete();
            $table->integer('stock')->default(0);
            $table->text('sku_suffix')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->text('image_url')->nullable();
        });

        Schema::create('product_specifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->index()->constrained('products')->cascadeOnDelete();
            $table->text('spec_key');
            $table->text('spec_value');
            $table->integer('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('product_reviews', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('product_id')->constrained('products')->cascadeOnDelete();
            $table->text('customer_name');
            $table->string('customer_phone', 50)->nullable();
            $table->integer('rating')->default(5);
            $table->text('comment')->nullable();
            $table->boolean('is_approved')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->text('review_text')->nullable();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['product_id', 'is_approved']);
        });

        Schema::create('stock_adjustments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('variant_id')->index()->constrained('product_variants')->cascadeOnDelete();
            $table->integer('previous_stock')->default(0);
            $table->integer('new_stock')->default(0);
            $table->text('reason')->nullable();
            $table->foreignUuid('adjusted_by')->nullable()->index()->constrained('users');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->foreignUuid('product_id')->nullable()->index()->constrained('products');
            $table->uuid('product_size_id')->nullable();
            $table->text('size')->nullable();
            $table->integer('adjustment')->nullable();
            $table->text('notes')->nullable();
        });
    }

    public function down(): void
    {
        foreach (['stock_adjustments', 'product_reviews', 'product_specifications', 'product_variants', 'product_images',
            'product_categories', 'products', 'sizes', 'colors', 'categories', 'brands'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
