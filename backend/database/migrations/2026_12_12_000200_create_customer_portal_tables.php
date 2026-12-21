<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customer dashboard: saved products, address book, and return / refund requests.
 * All three are read and written through /functions/v1/customer-portal (signed-in customer, own rows only);
 * the Data API only lets staff touch them (policies.php).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_wishlist_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_id')->constrained('customers')->cascadeOnDelete();
            $table->foreignUuid('product_id')->constrained('products')->cascadeOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['customer_id', 'product_id']);
        });

        Schema::create('customer_addresses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_id')->index()->constrained('customers')->cascadeOnDelete();
            $table->string('label', 50)->default('Home');
            $table->string('name', 200);
            $table->string('phone', 50);
            $table->text('address');
            $table->string('city', 100)->nullable();
            $table->string('area', 100)->nullable();
            $table->boolean('is_default')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('return_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->index()->constrained('orders')->cascadeOnDelete();
            $table->foreignUuid('customer_id')->nullable()->index()->constrained('customers')->nullOnDelete();
            $table->string('reason', 40);
            $table->text('details')->nullable();
            $table->json('items')->nullable();
            // requested → approved | rejected → received → refunded; cancelled when the customer withdraws it
            $table->string('status', 24)->default('requested')->index();
            $table->text('staff_note')->nullable();
            $table->dateTime('resolved_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['return_requests', 'customer_addresses', 'customer_wishlist_items'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
