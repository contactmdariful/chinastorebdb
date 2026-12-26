<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** ad_purchase_events: which confirmed orders were already reported to an ad platform (today: TikTok Events API). */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('ad_purchase_events')) {
            Schema::create('ad_purchase_events', function (Blueprint $table) {
                $table->string('order_id', 36);
                $table->string('platform', 20);
                $table->string('event_id', 100);
                $table->string('status', 20)->default('pending');
                $table->unsignedSmallInteger('retry_count')->default(0);
                $table->text('error_message')->nullable();
                $table->dateTime('last_try_at')->nullable();
                $table->dateTime('sent_at')->nullable();
                $table->primary(['order_id', 'platform']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_purchase_events');
    }
};
