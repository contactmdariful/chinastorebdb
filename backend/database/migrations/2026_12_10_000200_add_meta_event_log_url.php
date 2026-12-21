<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// meta_event_log (from Supabase) now also records every Conversions API event we send, with the page path,
// for Admin → Meta events. Supabase never had this column (SupabaseImportPlan::localOnlyColumns).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('meta_event_log', function (Blueprint $t) {
            $t->string('event_url', 512)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('meta_event_log', fn (Blueprint $t) => $t->dropColumn('event_url'));
    }
};
