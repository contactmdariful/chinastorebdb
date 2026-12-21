<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * On phones the "Warm Offer" description section showed its photo first, right under the hero photo.
 * The title, text and order button now come first. The computer layout is the same.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('landing_pages')->where('template_key', 'warm-offer')->get(['id', 'content']) as $page) {
            $content = json_decode((string) $page->content);
            if (! is_object($content)) {
                continue;
            }
            foreach ($content->sections ?? [] as $section) {
                if ($section->reverseM ?? false) {
                    $section->reverseM = false;
                }
            }
            DB::table('landing_pages')->where('id', $page->id)->update([
                'content' => json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION),
            ]);
        }
    }

    public function down(): void {}
};
