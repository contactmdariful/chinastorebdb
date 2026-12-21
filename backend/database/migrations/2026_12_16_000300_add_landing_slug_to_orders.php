<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Orders remember which landing page they were placed on (orders.landing_slug). Older orders are filled in from the
 * page address saved on them (checkout page first, then the landing address) when it is a real landing page.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('orders', 'landing_slug')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('landing_slug', 120)->nullable()->index();
            });
        }

        $slugs = DB::table('landing_pages')->pluck('slug')->all();
        if ($slugs === []) {
            return;
        }
        DB::table('orders')->whereNull('landing_slug')
            ->where(fn ($q) => $q->where('meta_checkout_url', 'like', '%/lp/%')->orWhere('meta_landing_url', 'like', '%/lp/%'))
            ->select(['id', 'meta_checkout_url', 'meta_landing_url'])->orderBy('id')
            ->chunk(500, function ($rows) use ($slugs) {
                foreach ($rows as $r) {
                    foreach ([$r->meta_checkout_url, $r->meta_landing_url] as $url) {
                        if (is_string($url) && preg_match('#/lp/([a-z0-9][a-z0-9-]*)#', $url, $m) && in_array($m[1], $slugs, true)) {
                            DB::table('orders')->where('id', $r->id)->update(['landing_slug' => $m[1]]);
                            break;
                        }
                    }
                }
            });
    }

    public function down(): void
    {
        if (Schema::hasColumn('orders', 'landing_slug')) {
            Schema::table('orders', fn (Blueprint $t) => $t->dropColumn('landing_slug'));
        }
    }
};
