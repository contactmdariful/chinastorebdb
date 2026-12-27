<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Offer rules (cart discount tiers, free delivery above an amount) and the record of which order used which offer.
 * Prices are always decided on the server: the checkout only shows what public_offer_quote says.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('offers', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 120);
            $t->string('type', 24); // cart_discount, free_shipping
            $t->text('config'); // JSON, checked by App\Support\Orders\Offers::normalize()
            $t->boolean('is_active')->default(true);
            $t->boolean('stack_coupon')->default(false); // may be used together with an ad-link coupon
            $t->integer('priority')->default(0);
            $t->dateTime('starts_at')->nullable();
            $t->dateTime('ends_at')->nullable();
            $t->dateTime('created_at')->useCurrent();
            $t->dateTime('updated_at')->nullable();
            $t->index(['is_active', 'type']);
        });
        Schema::create('offer_uses', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->char('offer_id', 36);
            $t->char('order_id', 36);
            $t->decimal('discount', 12, 2)->default(0);
            $t->boolean('free_shipping')->default(false);
            $t->dateTime('created_at')->useCurrent();
            $t->unique(['offer_id', 'order_id']);
            $t->index('order_id');
            $t->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('offer_uses');
        Schema::dropIfExists('offers');
    }
};
