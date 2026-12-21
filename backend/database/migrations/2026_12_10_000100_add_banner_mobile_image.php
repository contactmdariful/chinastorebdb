<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Home banners (local to this install, not in Supabase): an optional phone-sized image per banner.
 * Phones show it instead of the wide desktop image, so a banner's design is never cut on small screens.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            if (! Schema::hasColumn('banners', 'mobile_image_url')) {
                $table->text('mobile_image_url')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('banners', fn (Blueprint $table) => $table->dropColumn('mobile_image_url'));
    }
};
