<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** order_locks: which staff member is working on an order right now (a lock is live while last_seen is recent). */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('order_locks')) {
            Schema::create('order_locks', function (Blueprint $table) {
                $table->string('order_id', 36)->primary();
                $table->string('user_id', 36)->index();
                $table->string('user_name', 120);
                $table->dateTime('locked_at');
                $table->dateTime('last_seen')->index();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('order_locks');
    }
};
