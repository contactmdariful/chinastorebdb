<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * "Warm Offer" pages move to the owner's Lal Salu font with larger, easier to read text.
 * A size is changed only where it is still the template's old one (or was never set), so sizes chosen
 * in the editor, all wording and all media stay. The earlier version remains in the page's History.
 */
return new class extends Migration
{
    /** Old size => [new size, new phone size or null]. */
    private const HEADING = [40 => [50, 40], 30 => [38, 32], 32 => [40, 32], 28 => [36, 30]];

    private const TEXT = [16 => 21, 18 => 23, 14 => 18];

    /** Widgets the template left at their default size. */
    private const UNSET = ['badge' => 24, 'button' => 24, 'icon-list' => 22, 'icon-box' => 21];

    public function up(): void
    {
        foreach (DB::table('landing_pages')->where('template_key', 'warm-offer')->get(['id', 'content']) as $page) {
            $content = json_decode((string) $page->content);
            if (! is_object($content) || ! isset($content->theme) || ! is_object($content->theme)) {
                continue;
            }
            $content->theme->font = 'lalsalu';
            foreach ($content->sections ?? [] as $section) {
                foreach ($section->columns ?? [] as $column) {
                    foreach ($column->widgets ?? [] as $widget) {
                        $this->enlarge($widget);
                    }
                }
            }
            DB::table('landing_pages')->where('id', $page->id)->update([
                'content' => json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION),
            ]);
        }
    }

    public function down(): void {}

    private function enlarge(object $widget): void
    {
        // An empty style may arrive as [] instead of {}.
        $style = (object) ($widget->style ?? []);
        $type = $widget->type ?? '';
        $size = $style->size ?? null;

        if ($type === 'heading' && isset(self::HEADING[$size])) {
            // The main title is picked out in the strong orange.
            if ($size === 40) {
                $style->color ??= 'deep';
            }
            [$style->size, $phone] = self::HEADING[$size];
            $m = (object) ($style->m ?? []);
            if (! isset($m->size) || $m->size == 30) {
                $m->size = $phone;
                $style->m = $m;
            }
        } elseif ($type === 'text' && isset(self::TEXT[$size])) {
            $style->size = self::TEXT[$size];
            // The two product descriptions were in the faint colour.
            if ($size === 18 && ($style->color ?? null) === 'muted') {
                unset($style->color);
            }
        } elseif (isset(self::UNSET[$type]) && $size === null) {
            $style->size = self::UNSET[$type];
        }

        $widget->style = $style;
    }
};
