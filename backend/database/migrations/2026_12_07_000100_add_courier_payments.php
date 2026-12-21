<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * courier_payments: Steadfast payouts read from its API (GET /payments, /payments/{id}). Local only (no Supabase table).
 * Each payout says how much COD was collected, the delivery charges taken (due_bills) and the COD fee (charges);
 * SteadfastPayments spreads those over the parcels in it and stores them on the orders.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('courier_payments')) {
            return;
        }
        Schema::create('courier_payments', function (Blueprint $t) {
            $t->string('payment_id', 60)->primary();
            $t->string('courier', 20)->default('steadfast');
            $t->string('method', 40)->nullable();
            $t->string('status', 30)->nullable();
            $t->decimal('amount', 12, 2)->default(0);
            $t->decimal('due_bills', 12, 2)->default(0);
            $t->decimal('paid_bills', 12, 2)->default(0);
            $t->decimal('charges', 12, 2)->default(0);
            $t->decimal('total', 12, 2)->default(0);
            $t->unsignedInteger('parcels')->default(0);
            $t->unsignedInteger('matched_orders')->default(0);
            $t->dateTime('requested_at', 6)->nullable();
            $t->dateTime('paid_at', 6)->nullable()->index();
            $t->dateTime('synced_at', 6)->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('courier_payments');
    }
};
