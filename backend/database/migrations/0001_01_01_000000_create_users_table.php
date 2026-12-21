<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Replaces Supabase auth.users. IDs are the same UUIDs as in Supabase so every
 * created_by / actor_id / user_id reference keeps working after the import.
 * Supabase stores bcrypt hashes; Laravel's default hasher is bcrypt, so imported
 * passwords keep working.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name')->nullable();
            $table->string('email')->nullable()->unique();
            $table->string('phone', 50)->nullable()->unique();
            $table->dateTime('email_verified_at', 6)->nullable();
            $table->dateTime('phone_verified_at', 6)->nullable();
            $table->string('password')->nullable();
            $table->json('user_metadata')->nullable();
            $table->json('app_metadata')->nullable();
            $table->dateTime('last_sign_in_at', 6)->nullable();
            $table->dateTime('banned_until', 6)->nullable();
            $table->rememberToken();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary();
            $table->string('token');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->foreignUuid('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });

        // GoTrue-compatible login sessions (supabase-js auth). Refresh tokens are stored as SHA-256 hashes,
        // rotated on every refresh; reusing an old one (outside a 10 s grace) revokes the whole session.
        Schema::create('auth_sessions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->index()->constrained('users')->cascadeOnDelete();
            $table->text('user_agent')->nullable();
            $table->string('ip', 64)->nullable();
            $table->dateTime('revoked_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('auth_refresh_tokens', function (Blueprint $table) {
            $table->id();
            $table->char('token_hash', 64)->unique();
            $table->foreignUuid('session_id')->index()->constrained('auth_sessions')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->boolean('revoked')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('revoked_at', 6)->nullable();
        });

        // Named counters (order numbers). Replaces the Postgres order-number trigger:
        // read with SELECT ... FOR UPDATE inside the order transaction.
        Schema::create('sequences', function (Blueprint $table) {
            $table->string('name', 64)->primary();
            $table->unsignedBigInteger('value')->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sequences');
        Schema::dropIfExists('auth_refresh_tokens');
        Schema::dropIfExists('auth_sessions');
        Schema::dropIfExists('sessions');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('users');
    }
};
