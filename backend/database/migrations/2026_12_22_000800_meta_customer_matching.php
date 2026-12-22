<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Meta gets the buyer's hashed details (match quality) unless the admin switches it off; a choice already stored stays. */
return new class extends Migration
{
    public function up(): void
    {
        $value = DB::table('site_settings')->where('key', 'meta_tracking_config')->value('value');
        $config = $value !== null ? json_decode((string) $value, true) : null;
        if (is_array($config) && ! array_key_exists('purchase_customer_matching', $config)) {
            $config['purchase_customer_matching'] = true;
            DB::table('site_settings')->where('key', 'meta_tracking_config')->update(['value' => json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)]);
        }
    }

    public function down(): void {}
};
