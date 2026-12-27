<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Staff 2-step login (authenticator app, optional per user) and a log of sign-in attempts. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_totp', function (Blueprint $table) {
            $table->foreignUuid('user_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->text('secret_enc');
            $table->dateTime('confirmed_at', 6)->nullable();
            $table->json('recovery_hashes')->nullable();
            $table->unsignedBigInteger('last_step')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
        });

        Schema::create('login_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('email', 190)->index();
            $table->foreignUuid('user_id')->nullable()->index()->constrained('users')->nullOnDelete();
            $table->string('ip', 64)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->string('outcome', 24);
            $table->dateTime('created_at', 6)->useCurrent()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('login_events');
        Schema::dropIfExists('user_totp');
    }
};
