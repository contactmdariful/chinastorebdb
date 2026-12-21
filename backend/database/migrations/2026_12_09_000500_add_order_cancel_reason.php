<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** orders.cancel_reason (local only): why staff cancelled (no answer, fake, changed mind, price, …) for reports. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'cancel_reason')) {
                $table->string('cancel_reason', 64)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->dropColumn('cancel_reason'));
    }
};
