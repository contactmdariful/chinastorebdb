<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Whether each sent event carried the ad click ID (fbc) and an IPv6 address, for Admin → Meta events.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('meta_event_log', function (Blueprint $t) {
            $t->boolean('has_fbc')->nullable();
            $t->boolean('has_ipv6')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('meta_event_log', fn (Blueprint $t) => $t->dropColumn(['has_fbc', 'has_ipv6']));
    }
};
