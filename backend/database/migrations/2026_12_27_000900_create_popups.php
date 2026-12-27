<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Offer popups (Online Store → Popups): an image popup with its own pages, audience, trigger and frequency rules,
 * and one counter row per popup and day (views, clicks, closes). The browser decides when to show one; the server
 * only hands out the active popups and counts.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('popups', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 120);
            $t->boolean('is_active')->default(true);
            $t->integer('priority')->default(0);
            $t->dateTime('starts_at')->nullable();
            $t->dateTime('ends_at')->nullable();
            $t->text('image_desktop')->nullable();
            $t->text('image_mobile')->nullable();
            $t->string('alt_text', 160)->nullable();
            $t->string('link_url', 500)->nullable();
            $t->text('rules'); // JSON, checked by App\Support\Popups::normalize()
            $t->dateTime('created_at')->useCurrent();
            $t->dateTime('updated_at')->nullable();
            $t->index(['is_active', 'priority']);
        });
        Schema::create('popup_stats', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->char('popup_id', 36);
            $t->date('day');
            $t->unsignedInteger('views')->default(0);
            $t->unsignedInteger('clicks')->default(0);
            $t->unsignedInteger('closes')->default(0);
            $t->unique(['popup_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('popup_stats');
        Schema::dropIfExists('popups');
    }
};
