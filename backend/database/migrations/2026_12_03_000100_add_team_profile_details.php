<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Team → Edit profile and My Profile save designation, address, emergency contact and notes.
 * The live Supabase table never had these columns, so every save of that form failed there too
 * ("Edge Function returned a non-2xx status code"). Nullable; existing rows are untouched.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('team_profiles', function (Blueprint $table) {
            if (! Schema::hasColumn('team_profiles', 'designation')) {
                $table->string('designation', 120)->nullable();
            }
            if (! Schema::hasColumn('team_profiles', 'address')) {
                $table->text('address')->nullable();
            }
            if (! Schema::hasColumn('team_profiles', 'emergency_contact')) {
                $table->string('emergency_contact', 50)->nullable();
            }
            if (! Schema::hasColumn('team_profiles', 'notes')) {
                $table->text('notes')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('team_profiles', function (Blueprint $table) {
            $table->dropColumn(['designation', 'address', 'emergency_contact', 'notes']);
        });
    }
};
