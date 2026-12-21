<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customers, couriers, orders and everything attached to an order.
 *
 * Postgres partial unique indexes become STORED generated columns + a normal unique index:
 *   orders.abandoned_phone_key = phone only while the order is an active Incomplete (abandoned) draft,
 *   so each phone has at most one active draft (same rule as unique_active_abandoned_order_per_phone).
 * The importer never writes generated columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('phone', 50)->index();
            $table->text('email')->nullable();
            $table->text('address')->nullable();
            $table->text('city')->nullable();
            $table->text('area')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->integer('risk_score')->default(0);
            $table->boolean('is_blocked')->default(false);
            $table->text('block_reason')->nullable();
            $table->text('notes')->nullable();
            $table->integer('total_orders')->default(0);
            $table->integer('successful_orders')->default(0);
            $table->integer('cancelled_orders')->default(0);
            $table->boolean('is_deleted')->default(false);
            $table->dateTime('deleted_at', 6)->nullable();
            $table->uuid('auth_user_id')->nullable()->index();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('customer_auth_tokens', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_id')->index()->constrained('customers')->cascadeOnDelete();
            $table->string('token')->unique();
            $table->dateTime('expires_at', 6);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('customer_otps', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('phone', 50)->index();
            $table->string('otp', 20);
            $table->dateTime('expires_at', 6);
            $table->boolean('is_used')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
        });

        // api_key / api_secret are courier credentials: staff-only, never in public responses.
        Schema::create('couriers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('code', 50)->unique();
            $table->text('api_key')->nullable();
            $table->text('api_secret')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['is_active', 'name']);
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('order_number', 32)->nullable()->unique();
            $table->foreignUuid('customer_id')->constrained('customers');
            $table->string('status', 32)->default('pending')->index();
            $table->string('payment_status', 32)->default('pending');
            $table->string('shipping_zone', 64)->default('inside_dhaka');
            $table->decimal('shipping_cost', 12, 2)->default(0);
            $table->decimal('subtotal', 12, 2)->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->text('customer_name');
            $table->string('customer_phone', 50)->index();
            $table->text('customer_address');
            $table->text('notes')->nullable();
            $table->text('admin_notes')->nullable();
            $table->integer('risk_score')->default(0);
            $table->boolean('is_flagged')->default(false);
            $table->foreignUuid('courier_id')->nullable()->index()->constrained('couriers');
            $table->string('consignment_id', 100)->nullable()->index();
            $table->string('tracking_code', 100)->nullable()->index();
            $table->boolean('is_deleted')->default(false);
            $table->dateTime('deleted_at', 6)->nullable();
            $table->boolean('requires_advance_payment')->default(false);
            $table->string('advance_payment_status', 32)->default('not_required');
            $table->decimal('advance_payment_amount', 12, 2)->nullable();
            $table->text('payment_transaction_id')->nullable();
            $table->decimal('discount_amount', 12, 2)->nullable();
            $table->text('discount_note')->nullable();
            $table->string('device_id', 128)->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->index();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('fb_click_id')->nullable();
            $table->text('fb_source')->nullable();
            $table->text('fbp')->nullable();
            $table->text('fbc')->nullable();
            $table->string('advance_payment_zone', 64)->nullable();
            $table->string('advance_payment_method', 64)->nullable();
            $table->uuid('checkout_request_id')->nullable()->unique();
            $table->string('packing_status', 32)->default('not_packed');
            $table->string('booking_status', 32)->default('not_booked');
            $table->string('pickup_status', 32)->default('not_picked');
            $table->string('return_status', 32)->default('none');
            $table->text('exception_reason')->nullable();
            $table->json('recovery_metadata')->nullable();
            $table->dateTime('meta_click_time', 6)->nullable();
            $table->text('meta_landing_url')->nullable();
            $table->text('meta_checkout_url')->nullable();
            $table->text('meta_client_user_agent')->nullable();
            $table->dateTime('confirmed_at', 6)->nullable();
            $table->string('abandoned_phone_key', 50)->nullable()
                ->storedAs("IF(`status` = 'abandoned' AND `is_deleted` = 0, `customer_phone`, NULL)")->unique();
            $table->index(['customer_id', 'created_at']);
            $table->index(['status', 'created_at']);
            $table->index(['customer_phone', 'is_deleted', 'created_at']);
            $table->index(['device_id', 'is_deleted', 'created_at']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->index()->constrained('orders')->cascadeOnDelete();
            $table->foreignUuid('product_id')->index()->constrained('products');
            $table->text('product_name');
            $table->decimal('product_price', 12, 2);
            $table->string('size')->default('');
            $table->text('color')->nullable();
            $table->integer('quantity')->default(1);
            $table->decimal('total', 12, 2)->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->decimal('cost_price', 12, 2)->nullable();
        });

        // Append-only order timeline (Postgres wrote it from triggers; Laravel writes it from OrderObserver).
        Schema::create('order_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('event_type', 64);
            $table->string('field', 64)->nullable();
            $table->text('old_value')->nullable();
            $table->text('new_value')->nullable();
            $table->string('source', 32)->default('system');
            $table->uuid('actor_id')->nullable();
            $table->json('details')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['order_id', 'created_at']);
        });

        Schema::create('order_advance_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id')->index();
            $table->uuid('customer_id')->nullable();
            $table->decimal('required_amount', 12, 2)->default(0);
            $table->foreignUuid('selected_payment_method_id')->nullable()->index()->constrained('payment_methods')->nullOnDelete();
            $table->text('transaction_id')->nullable();
            $table->text('sender_mobile')->nullable();
            $table->text('screenshot_url')->nullable();
            $table->text('customer_note')->nullable();
            $table->text('admin_note')->nullable();
            $table->string('verification_status', 32)->default('submitted')->index();
            $table->text('rejection_reason')->nullable();
            $table->dateTime('submitted_at', 6)->nullable()->useCurrent();
            $table->dateTime('verified_at', 6)->nullable();
            $table->uuid('verified_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->index()->constrained('orders')->cascadeOnDelete();
            $table->decimal('amount', 12, 2);
            $table->string('method', 32)->default('cod');
            $table->string('status', 32)->default('pending');
            $table->text('transaction_id')->nullable();
            $table->json('gateway_response')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->foreignUuid('customer_id')->nullable()->index()->constrained('customers');
        });

        Schema::create('abandoned_checkouts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('customer_name')->nullable();
            $table->string('customer_phone', 50);
            $table->text('customer_address')->nullable();
            $table->string('shipping_zone', 64)->nullable();
            $table->json('cart_items');
            $table->decimal('subtotal', 12, 2)->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->string('device_id', 128)->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->boolean('notified')->default(false);
            $table->boolean('recovered')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->foreignUuid('converted_order_id')->nullable()->index()->constrained('orders');
            $table->string('status', 32)->default('pending');
            $table->dateTime('expires_at', 6); // app sets now() + 24 h (Postgres default expression)
            $table->decimal('rating', 6, 2)->nullable();
            $table->string('rating_source', 64)->nullable();
            $table->index(['customer_phone', 'status']);
            $table->index(['status', 'expires_at']);
        });

        Schema::create('return_inspections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->index()->constrained('orders')->cascadeOnDelete();
            $table->foreignUuid('order_item_id')->unique()->constrained('order_items')->cascadeOnDelete();
            $table->integer('good_qty')->default(0);
            $table->integer('damaged_qty')->default(0);
            $table->text('note')->nullable();
            $table->boolean('restocked')->default(false);
            $table->uuid('inspected_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('order_limit_notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('phone', 50)->index();
            $table->string('device_id', 128)->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->dateTime('notified_at', 6)->useCurrent();
            $table->boolean('is_sent')->default(false);
        });

        Schema::create('blocked_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('type', 32);
            $table->string('value');
            $table->text('reason')->nullable();
            $table->foreignUuid('created_by')->nullable()->index()->constrained('users');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['type', 'value']);
        });

        Schema::create('fraud_check_cache', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('phone', 50)->unique();
            $table->json('result')->nullable();
            $table->dateTime('checked_at', 6)->useCurrent();
            $table->decimal('rating', 6, 2)->nullable();
            $table->integer('total_deliveries')->nullable()->default(0);
            $table->integer('successful_deliveries')->nullable()->default(0);
            $table->integer('failed_deliveries')->nullable()->default(0);
            $table->dateTime('expires_at', 6)->nullable();
            $table->json('courier_data')->nullable();
            $table->string('source', 64)->nullable()->default('new_customer');
            $table->dateTime('cached_at', 6)->nullable()->useCurrent();
            $table->dateTime('updated_at', 6)->nullable()->useCurrent();
            $table->boolean('is_fallback')->nullable()->default(false);
        });
    }

    public function down(): void
    {
        foreach (['fraud_check_cache', 'blocked_entries', 'order_limit_notifications', 'return_inspections', 'abandoned_checkouts',
            'payments', 'order_advance_payments', 'order_events', 'order_items', 'orders', 'couriers', 'customer_otps',
            'customer_auth_tokens', 'customers'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
