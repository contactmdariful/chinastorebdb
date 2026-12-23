<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// A/B test: visitors of this page are split, a share of them is sent to page `ab_slug` (same visitor, same page every time).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $t) {
            if (! Schema::hasColumn('landing_pages', 'ab_slug')) {
                $t->string('ab_slug', 120)->nullable();
            }
            if (! Schema::hasColumn('landing_pages', 'ab_share')) {
                $t->unsignedTinyInteger('ab_share')->default(50);
            }
            if (! Schema::hasColumn('landing_pages', 'ab_started_at')) {
                $t->timestamp('ab_started_at')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $t) {
            foreach (['ab_slug', 'ab_share', 'ab_started_at'] as $c) {
                if (Schema::hasColumn('landing_pages', $c)) {
                    $t->dropColumn($c);
                }
            }
        });
    }
};
