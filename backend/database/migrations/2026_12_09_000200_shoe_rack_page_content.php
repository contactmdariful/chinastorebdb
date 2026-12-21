<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Owner-approved content move for the LuxeSteel shoe rack page (9 Dec 2026):
 * - the hand-written offer box, FAQ and "order today / limited time" block leave the description
 *   (price, savings and delivery now come from the product and Settings, so they can never go stale);
 * - its FAQ becomes the product's own FAQ list (delivery, payment and charge answers come from Settings);
 * - key benefits and size/spec rows are added as structured fields.
 * Runs once: skipped when the product is missing or already has highlights. The old description is kept
 * in storage/app/backups/ so it can be restored.
 */
return new class extends Migration
{
    private const SLUG = 'zabely-luxesteel-shoe-organizer-rack';

    public function up(): void
    {
        $p = DB::table('products')->where('slug', self::SLUG)->first(['id', 'description_html', 'highlights', 'faqs']);
        if (! $p || ($p->highlights !== null && $p->highlights !== '' && $p->highlights !== '[]')) {
            return;
        }

        $html = (string) $p->description_html;
        Storage::disk('local')->put('backups/'.self::SLUG.'-description-'.now('UTC')->format('Ymd-His').'.html', $html);
        $cut = strpos($html, '<hr><h3>🎁 এখনকার অফার</h3>');
        if ($cut !== false) {
            $html = substr($html, 0, $cut);
        }

        $changes = [
            'description_html' => $html,
            'highlights' => json_encode([
                '১০০% স্টেইনলেস স্টিল, মরিচা ধরে না',
                '৪ লেয়ার, প্রতি লেয়ারে ৩–৪ জোড়া, মোট প্রায় ১৬ জোড়া',
                'মজবুত ফ্রেম, ভারী ওজন নেয়',
                'সম্পূর্ণ জোড়া লাগানো অবস্থায় আসে, নিজে কিছু জুড়তে হয় না',
                'সাধারণ ঘরোয়া ব্যবহারে মরিচার লাইফটাইম গ্যারান্টি',
            ], JSON_UNESCAPED_UNICODE),
            'updated_at' => now('UTC')->format('Y-m-d H:i:s.u'),
        ];
        $faqs = json_decode((string) $p->faqs, true);
        if (! is_array($faqs) || $faqs === []) {
            $changes['faqs'] = json_encode([
                ['q' => 'মরিচা ধরবে কি?', 'a' => 'না। এটা স্টেইনলেস স্টিলের তৈরি, তাই সাধারণ ব্যবহারে মরিচা ধরে না।'],
                ['q' => 'ফিটিং করা কি কঠিন?', 'a' => 'না। র‍্যাকটি সম্পূর্ণ জোড়া লাগানো অবস্থায় আসে, নিজে কিছু জুড়তে হয় না।'],
            ], JSON_UNESCAPED_UNICODE);
        }
        DB::table('products')->where('id', $p->id)->update($changes);

        if (! DB::table('product_specifications')->where('product_id', $p->id)->exists()) {
            $rows = [['ম্যাটেরিয়াল', '১০০% স্টেইনলেস স্টিল'], ['লেয়ার', '৪টি'], ['উচ্চতা', '৩০ ইঞ্চি'],
                ['চওড়া', '২৬ ইঞ্চি'], ['গভীরতা', '১১ ইঞ্চি'], ['রঙ', 'সিলভার (স্টিল ফিনিশ)']];
            foreach ($rows as $i => [$k, $v]) {
                DB::table('product_specifications')->insert(['id' => (string) Str::uuid(), 'product_id' => $p->id,
                    'spec_key' => $k, 'spec_value' => $v, 'sort_order' => $i, 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
            }
        }
        DB::table('storefront_revision')->where('id', 1)->update(['rev' => DB::raw('rev + 1'), 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
    }

    public function down(): void
    {
        // Content change: restore from storage/app/backups/ by hand if ever needed.
    }
};
