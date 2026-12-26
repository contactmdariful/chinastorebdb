<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A closed month: the profit numbers as they stood when an admin closed it. Server-only; read through the finance RPCs. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_closings', function (Blueprint $t) {
            $t->char('month', 7)->primary(); // YYYY-MM (Dhaka)
            $t->longText('snapshot');
            $t->decimal('net_profit', 14, 2)->default(0);
            $t->char('closed_by', 36)->nullable();
            $t->dateTime('closed_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('finance_closings');
    }
};
