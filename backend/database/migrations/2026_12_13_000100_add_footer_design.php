<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Footer look: the "We Accept" payment image and one JSON text value with colours, toggles and sizes. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('footer_settings', function (Blueprint $table) {
            if (!Schema::hasColumn('footer_settings', 'payment_image_url')) {
                $table->text('payment_image_url')->nullable();
            }
            if (!Schema::hasColumn('footer_settings', 'design')) {
                $table->text('design')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('footer_settings', function (Blueprint $table) {
            foreach (['payment_image_url', 'design'] as $c) {
                if (Schema::hasColumn('footer_settings', $c)) {
                    $table->dropColumn($c);
                }
            }
        });
    }
};
