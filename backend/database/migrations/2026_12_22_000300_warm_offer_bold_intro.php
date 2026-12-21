<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The description under the main title of "Warm Offer" pages is bold, as in the template. A chosen weight stays. */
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
                        if (($widget->type ?? '') === 'text' && str_starts_with((string) ($widget->props->text ?? ''), 'এই কন*ডমটি ব্যবহার করলে')) {
                            $style = (object) ($widget->style ?? []);
                            $style->weight ??= 700;
                            $widget->style = $style;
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
