<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * WhatsApp messages sent through the shop's own linked WhatsApp number (see App\Support\WhatsApp\WhatsApp).
 * Every message is queued here first; a unique event_key means one event never sends twice.
 * Server-only table: read through the whatsapp function, never the public REST API.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_messages', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('event_key', 191)->unique();
            $t->string('kind', 60);
            $t->char('order_id', 36)->nullable()->index();
            $t->string('phone', 20);
            $t->text('body');
            $t->string('status', 20)->default('queued');
            $t->unsignedTinyInteger('attempts')->default(0);
            $t->string('last_error', 255)->nullable();
            $t->char('sent_by', 36)->nullable();
            $t->dateTime('next_attempt_at')->useCurrent();
            $t->dateTime('sent_at')->nullable();
            $t->dateTime('created_at')->useCurrent();
            $t->index(['status', 'next_attempt_at']);
            $t->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_messages');
    }
};
