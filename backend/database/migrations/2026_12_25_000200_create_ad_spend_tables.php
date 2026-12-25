<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Meta ad spend per ad per day (read from the Marketing API with a read-only token), the settings for that sync,
// and clicks on the site's WhatsApp / Call / Messenger buttons per day and source.
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('ad_spend_daily')) {
            Schema::create('ad_spend_daily', function (Blueprint $t) {
                $t->date('day');
                $t->string('ad_id', 40);
                $t->string('ad_name', 255)->nullable();
                $t->string('adset_id', 40)->nullable();
                $t->string('adset_name', 255)->nullable();
                $t->string('campaign_id', 40)->nullable()->index();
                $t->string('campaign_name', 255)->nullable();
                $t->decimal('spend', 12, 2)->default(0);
                $t->unsignedInteger('impressions')->default(0);
                $t->unsignedInteger('link_clicks')->default(0);
                $t->string('currency', 3)->nullable();
                $t->dateTime('updated_at')->nullable();
                $t->primary(['day', 'ad_id']);
            });
        }
        if (! Schema::hasTable('ad_report_settings')) {
            Schema::create('ad_report_settings', function (Blueprint $t) {
                $t->string('key', 40)->primary();
                $t->text('value')->nullable();
                $t->dateTime('updated_at')->nullable();
            });
        }
        if (! Schema::hasTable('contact_clicks')) {
            Schema::create('contact_clicks', function (Blueprint $t) {
                $t->date('day');
                $t->string('channel', 16);   // whatsapp | call | messenger
                $t->string('page', 120);     // path, e.g. /lp/rack or /product/x
                $t->string('src_channel', 24)->default('direct');
                $t->string('ad_key', 60)->default(''); // ad id, else campaign name (cut), else ''
                $t->unsignedInteger('clicks')->default(0);
                $t->primary(['day', 'channel', 'page', 'src_channel', 'ad_key'], 'contact_clicks_pk');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_clicks');
        Schema::dropIfExists('ad_report_settings');
        Schema::dropIfExists('ad_spend_daily');
    }
};
