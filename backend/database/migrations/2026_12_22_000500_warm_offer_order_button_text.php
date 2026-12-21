<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The owner wants "এখনই অর্ডার করুন" instead of "এখনই কিনুন" on "Warm Offer" pages. */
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
                foreach ($section->columns ?? [] as $column) {
                    foreach ($column->widgets ?? [] as $widget) {
                        if (($widget->type ?? '') === 'button' && ($widget->props->text ?? '') === 'এখনই কিনুন') {
                            $widget->props->text = 'এখনই অর্ডার করুন';
                        }
                    }
                }
            }
            DB::table('landing_pages')->where('id', $page->id)->update([
                'content' => json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION),
            ]);
        }
    }

    public function down(): void {}
};
