<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Site e-mail: the SMTP settings (the password is stored encrypted, in its own table so the generic data API can
 * never reach it) and the mail queue / log (one row per message; event_key makes every automatic mail go out once).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mail_settings', function (Blueprint $t) {
            $t->string('key', 40)->primary();
            $t->text('value')->nullable();
            $t->dateTime('updated_at')->nullable();
        });
        Schema::create('mail_messages', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('event_key', 191)->unique();
            $t->string('kind', 60);
            $t->char('order_id', 36)->nullable()->index();
            $t->string('to_email', 190);
            $t->string('subject', 255);
            $t->text('body');
            $t->string('status', 20)->default('queued'); // queued, sending, sent, failed, expired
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
        Schema::dropIfExists('mail_messages');
        Schema::dropIfExists('mail_settings');
    }
};
