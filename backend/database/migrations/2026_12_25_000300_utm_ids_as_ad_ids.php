<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Orders whose ad link carried Meta's ids in the utm tags (utm_content={{ad.id}} …): copy them into the id columns so
// the ad report can match them with ad spend.
return new class extends Migration
{
    public function up(): void
    {
        foreach (['campaign_id' => 'utm_campaign', 'adset_id' => 'utm_term', 'ad_id' => 'utm_content'] as $id => $tag) {
            DB::table('orders')->whereNull($id)->whereNotNull($tag)->select(['id', $tag])->chunkById(500, function ($rows) use ($id, $tag) {
                foreach ($rows as $r) {
                    if (preg_match('/^\d{6,40}$/', (string) $r->$tag)) {
                        DB::table('orders')->where('id', $r->id)->update([$id => $r->$tag]);
                    }
                }
            });
        }
    }

    public function down(): void {}
};
