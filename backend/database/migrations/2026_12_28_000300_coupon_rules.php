<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Coupon rules that depend on who is buying: first order only, a limit per customer, and a personal code for one phone
 * number. coupon_uses remembers which phone used which coupon on which order.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            $table->boolean('first_order_only')->default(false);
            $table->unsignedInteger('per_customer_limit')->nullable();
            $table->string('customer_phone', 20)->nullable()->index(); // 8801XXXXXXXXX: only this customer can use the code
        });
        Schema::create('coupon_uses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->char('coupon_id', 36);
            $table->char('order_id', 36);
            $table->string('phone', 20);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['coupon_id', 'order_id']);
            $table->index(['coupon_id', 'phone']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('coupon_uses');
        Schema::table('coupons', function (Blueprint $table) {
            $table->dropIndex(['customer_phone']);
            $table->dropColumn(['first_order_only', 'per_customer_limit', 'customer_phone']);
        });
    }
};
