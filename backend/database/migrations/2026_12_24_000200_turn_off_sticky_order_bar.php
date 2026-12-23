<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The owner does not want the bottom order bar on phones. It can be switched on again in Landing page settings. */
return new class extends Migration
{
    public function up(): void
    {
        $raw = DB::table('landing_settings')->where('key', 'general')->value('value');
        $settings = $raw === null ? null : json_decode((string) $raw);
        if (! $settings instanceof stdClass) {
            return; // nothing saved: the default is already off
        }
        $settings->stickyBar ??= new stdClass;
        $settings->stickyBar = (object) $settings->stickyBar;
        $settings->stickyBar->enabled = false;
        DB::table('landing_settings')->where('key', 'general')->update(['value' => json_encode($settings, JSON_UNESCAPED_UNICODE)]);
    }

    public function down(): void {}
};
