<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * "Warm Offer" pages get phone sizes: smaller text and less space on narrow screens only.
 * The computer layout stays, and a phone value chosen in the editor stays.
 */
return new class extends Migration
{
    /** Computer size => phone size. */
    private const TEXT = [21 => 16, 23 => 17, 18 => 14, 24 => 18];

    private const HEADING = [50 => 32, 38 => 26, 40 => 25, 36 => 23];

    private const OTHER = ['badge' => 17, 'button' => 19, 'icon-list' => 17, 'icon-box' => 16];

    /** Phone sizes the earlier update put on headings; those are replaced. */
    private const EARLIER = [50 => 40, 38 => 32, 40 => 32, 36 => 30];

    public function up(): void
    {
        foreach (DB::table('landing_pages')->where('template_key', 'warm-offer')->get(['id', 'content']) as $page) {
            $content = json_decode((string) $page->content);
            if (! is_object($content)) {
                continue;
            }
            foreach ($content->sections ?? [] as $section) {
                $style = (object) ($section->style ?? []);
                $pad = ($style->padT ?? 0) <= 10 ? 7 : 18;
                $this->phone($style, ['padT' => $pad, 'padB' => $pad]);
                $section->style = $style;

                foreach ($section->columns ?? [] as $column) {
                    foreach ($column->widgets ?? [] as $widget) {
                        $this->shrink($widget);
                    }
                }
            }
            DB::table('landing_pages')->where('id', $page->id)->update([
                'content' => json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION),
            ]);
        }
    }

    public function down(): void {}

    private function shrink(object $widget): void
    {
        $style = (object) ($widget->style ?? []);
        $type = $widget->type ?? '';
        $size = $style->size ?? 0;
        $phone = match ($type) {
            'heading' => self::HEADING[$size] ?? null,
            'text' => self::TEXT[$size] ?? null,
            default => self::OTHER[$type] ?? null,
        };

        if ($phone !== null) {
            $m = (object) ($style->m ?? []);
            if ($type === 'heading' && isset(self::EARLIER[$size]) && ($m->size ?? null) === self::EARLIER[$size]) {
                unset($m->size);
            }
            $style->m = $m;
            $this->phone($style, ['size' => $phone]);
        }
        if ($type === 'icon-list') {
            $this->phone($style, ['padT' => 10, 'padB' => 10, 'padL' => 12, 'padR' => 12]);
        }
        $widget->style = $style;
    }

    /** Adds phone values that are not set yet. */
    private function phone(object $style, array $values): void
    {
        $m = (object) ($style->m ?? []);
        foreach ($values as $key => $value) {
            $m->{$key} ??= $value;
        }
        $style->m = $m;
    }
};
