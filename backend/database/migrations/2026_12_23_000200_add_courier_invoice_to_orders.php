<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// The invoice text sent to the courier at booking (Steadfast shows it on its panel): our order number for new
// bookings; empty for parcels booked earlier, which used the internal order id.
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('orders', 'courier_invoice')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('courier_invoice', 64)->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('orders', 'courier_invoice')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->dropColumn('courier_invoice');
            });
        }
    }
};
