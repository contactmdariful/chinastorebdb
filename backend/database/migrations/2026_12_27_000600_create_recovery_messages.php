<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One row per recovery message tried for an incomplete order (the sequence's log and its "only once" guard):
 * the unique (order_id, step_key) is claimed before anything is sent, so two scheduler runs can never send twice.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('recovery_messages', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->char('order_id', 36);
            $t->string('step_key', 40);
            $t->string('channel', 12);
            $t->string('phone', 20);
            $t->string('status', 16)->default('sending'); // sending, queued, sent, failed
            $t->string('detail', 255)->nullable();
            $t->dateTime('created_at', 6)->useCurrent();
            $t->unique(['order_id', 'step_key']);
            $t->index(['phone', 'created_at']);
            $t->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recovery_messages');
    }
};
