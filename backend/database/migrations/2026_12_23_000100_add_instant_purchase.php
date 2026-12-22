<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Orders whose Meta Purchase goes at placement (Settings → Meta → manual Purchase control off). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->boolean('meta_purchase_instant')->default(false);
            $table->dateTime('meta_confirmed_sent_at', 6)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->dropColumn(['meta_purchase_instant', 'meta_confirmed_sent_at']));
    }
};
