<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Couriers need more than a key and a secret (Pathao login and store, Carrybee client context …), and a
 * private token in the callback address so only the courier can post status updates.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('couriers', function (Blueprint $table) {
            $table->json('settings')->nullable();
            $table->string('webhook_token', 64)->nullable();
        });
        foreach (DB::table('couriers')->pluck('id') as $id) {
            DB::table('couriers')->where('id', $id)->update(['webhook_token' => Str::random(40)]);
        }
    }

    public function down(): void
    {
        Schema::table('couriers', fn (Blueprint $table) => $table->dropColumn(['settings', 'webhook_token']));
    }
};
