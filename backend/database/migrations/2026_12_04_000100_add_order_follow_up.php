<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Follow-up calls: a pending order the customer could not confirm yet (no answer, busy, call back later)
 * moves to the Follow-up calls queue with a time for the next call. The status stays Pending, so SMS,
 * Meta and sales rules are unchanged. The frontend already reads call_status / follow_up_at.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'call_status')) {
                $table->string('call_status', 30)->nullable();
            }
            if (! Schema::hasColumn('orders', 'follow_up_at')) {
                $table->dateTime('follow_up_at', 6)->nullable();
            }
            if (! Schema::hasColumn('orders', 'follow_up_note')) {
                $table->string('follow_up_note', 500)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['call_status', 'follow_up_at', 'follow_up_note']);
        });
    }
};
