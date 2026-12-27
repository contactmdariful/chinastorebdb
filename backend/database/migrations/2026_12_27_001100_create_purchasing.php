<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Suppliers, purchase orders and supplier payments. Receiving a purchase order adds the goods to stock and moves the
 * product's average buying price (products.cost_price, staff only). Reached only through the "purchasing" function.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('suppliers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name', 190);
            $table->string('phone', 50)->nullable();
            $table->text('address')->nullable();
            $table->text('note')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('purchase_orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->unsignedInteger('po_number')->unique();
            $table->foreignUuid('supplier_id')->index()->constrained('suppliers');
            $table->string('status', 16)->default('ordered')->index(); // ordered | received | cancelled
            $table->date('ordered_at');
            $table->date('expected_at')->nullable();
            $table->dateTime('received_at', 6)->nullable();
            $table->decimal('extra_cost', 12, 2)->default(0); // freight, loading, customs: spread over the items by value
            $table->text('note')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('purchase_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('purchase_id')->index()->constrained('purchase_orders')->cascadeOnDelete();
            $table->foreignUuid('product_id')->index()->constrained('products');
            $table->foreignUuid('variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->unsignedInteger('qty');
            $table->decimal('unit_cost', 12, 2);
            // Filled when the order is received: what it really cost per unit with the extra costs, and the average before / after.
            $table->decimal('landed_unit_cost', 12, 2)->nullable();
            $table->decimal('prev_avg_cost', 12, 2)->nullable();
            $table->decimal('new_avg_cost', 12, 2)->nullable();
        });

        Schema::create('supplier_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('supplier_id')->index()->constrained('suppliers');
            $table->foreignUuid('purchase_id')->nullable()->index()->constrained('purchase_orders')->nullOnDelete();
            $table->decimal('amount', 12, 2);
            $table->date('paid_at');
            $table->string('method', 32)->nullable();
            $table->text('note')->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('supplier_payments');
        Schema::dropIfExists('purchase_items');
        Schema::dropIfExists('purchase_orders');
        Schema::dropIfExists('suppliers');
    }
};
