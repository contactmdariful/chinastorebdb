<?php

use App\Support\Orders\OrderSource;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Where each order came from (channel + the ad link's tags). Older website orders are filled in from the checkout
// address saved on them (utm_* and fbclid only); orders typed in by staff before this stay unknown (null).
return new class extends Migration
{
    private array $cols = ['src_channel', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'campaign_id', 'adset_id', 'ad_id', 'src_referrer'];

    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            if (! Schema::hasColumn('orders', 'src_channel')) {
                $t->string('src_channel', 24)->nullable()->index();
                $t->string('utm_source', 200)->nullable();
                $t->string('utm_medium', 200)->nullable();
                $t->string('utm_campaign', 200)->nullable();
                $t->string('utm_content', 200)->nullable();
                $t->string('utm_term', 200)->nullable();
                $t->string('campaign_id', 40)->nullable()->index();
                $t->string('adset_id', 40)->nullable();
                $t->string('ad_id', 40)->nullable()->index();
                $t->string('src_referrer', 120)->nullable();
            }
        });
        DB::table('orders')->whereNull('src_channel')->whereNotNull('checkout_request_id')
            ->select(['id', 'meta_checkout_url', 'meta_landing_url', 'fb_click_id'])
            ->chunkById(500, function ($rows) { // by id: rows leave the whereNull filter as they are filled in
                foreach ($rows as $r) {
                    $url = $r->meta_checkout_url && str_contains((string) $r->meta_checkout_url, '?') ? $r->meta_checkout_url : $r->meta_landing_url;
                    DB::table('orders')->where('id', $r->id)->update(OrderSource::fromUrl($url, $r->fb_click_id));
                }
            });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            foreach ($this->cols as $c) {
                if (Schema::hasColumn('orders', $c)) {
                    $t->dropColumn($c);
                }
            }
        });
    }
};
