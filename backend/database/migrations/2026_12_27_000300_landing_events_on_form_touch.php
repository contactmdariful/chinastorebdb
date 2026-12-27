<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Landing pages used to send AddToCart and InitiateCheckout the moment the page opened, which filled the audiences and
 * reports with people who had not started an order. They now go out when the visitor first clicks or types in the order
 * form. This switches the saved "send on open" setting off (it stays available in Landing settings).
 */
return new class extends Migration
{
    public function up(): void
    {
        $row = DB::table('landing_settings')->where('key', 'general')->first();
        if (! $row) {
            return;
        }
        $v = json_decode((string) $row->value, true);
        if (is_array($v) && ($v['autoEvents'] ?? false)) {
            $v['autoEvents'] = false;
            DB::table('landing_settings')->where('key', 'general')->update(['value' => json_encode($v, JSON_UNESCAPED_UNICODE)]);
            if (Schema::hasTable('storefront_revision')) {
                DB::table('storefront_revision')->where('id', 1)->increment('rev'); // cached pages pick the new setting up
            }
        }
    }

    public function down(): void
    {
    }
};
