<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** orders.cancel_note: the words staff add to the cancel reason ("said it is cheaper at Daraz"), shown on the order and in the Cancel reasons report. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'cancel_note')) {
                $table->string('cancel_note', 500)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'cancel_note')) {
                $table->dropColumn('cancel_note');
            }
        });
    }
};
