<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Banners can sit in more than the home slider: each one has a placement
 * (home_hero = the slider at the top, the default for every existing banner; home_strip / home_strip_2 =
 * the banner rows an admin adds to the home page). Existing banners keep showing exactly where they do now.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('banners', function (Blueprint $table) {
            if (! Schema::hasColumn('banners', 'placement')) {
                $table->string('placement', 40)->default('home_hero');
            }
        });
    }

    public function down(): void
    {
        Schema::table('banners', fn (Blueprint $table) => $table->dropColumn('placement'));
    }
};
