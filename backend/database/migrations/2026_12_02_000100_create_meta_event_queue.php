<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Not a Supabase table: browser Meta events waiting for the scheduler (MetaCapi::queue / flushQueue).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('meta_event_queue', function (Blueprint $t) {
            $t->id();
            $t->json('body');
            $t->string('ip', 64)->nullable();
            $t->text('user_agent')->nullable();
            $t->unsignedTinyInteger('attempts')->default(0);
            $t->dateTime('created_at', 6);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('meta_event_queue');
    }
};
