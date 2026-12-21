<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner request (16 Dec 2026): a video section right after the hero on the LuxeSteel landing page. It is empty until the
 * owner pastes a YouTube link in the editor, and an empty video section is not shown on the live page. Runs once; skipped when the
 * page is missing or already has a video widget. The previous content is saved to the page history first.
 */
return new class extends Migration
{
    private const SLUG = 'shoe-organizer-rack';

    public function up(): void
    {
        $p = DB::table('landing_pages')->where('slug', self::SLUG)->whereNull('deleted_at')->first(['id', 'title', 'status', 'content', 'custom_html', 'custom_css']);
        $content = $p ? json_decode((string) $p->content, true) : null;
        if (! is_array($content) || ! is_array($content['sections'] ?? null)) {
            return;
        }
        $at = null;
        foreach ($content['sections'] as $i => $s) {
            foreach ((array) ($s['columns'] ?? []) as $c) {
                foreach ((array) ($c['widgets'] ?? []) as $w) {
                    if (($w['type'] ?? '') === 'video') {
                        return;
                    }
                }
            }
            if ($at === null && ($s['style']['deco'] ?? null) === 'hero') {
                $at = $i + 1;
            }
        }
        if ($at === null) {
            return;
        }

        $now = now('UTC')->format('Y-m-d H:i:s');
        $this->snapshot($p, (string) $p->content, $now);
        array_splice($content['sections'], $at, 0, [json_decode(self::section(), true)]);
        $new = json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        DB::table('landing_pages')->where('id', $p->id)->update(['content' => $new, 'updated_at' => $now]);
        $this->snapshot($p, $new, $now);
    }

    private function snapshot(object $p, string $content, string $now): void
    {
        $hash = md5($content.'|'.($p->custom_html ?? '').'|'.($p->custom_css ?? '').'|'.$p->title);
        if (DB::table('landing_page_revisions')->where('page_id', $p->id)->where('hash', $hash)->exists()) {
            return;
        }
        DB::table('landing_page_revisions')->insert([
            'id' => (string) Str::uuid(), 'page_id' => $p->id, 'title' => $p->title, 'status' => $p->status, 'hash' => $hash,
            'content' => $content, 'custom_html' => $p->custom_html, 'custom_css' => $p->custom_css, 'created_by' => null, 'created_at' => $now,
        ]);
    }

    private static function section(): string
    {
        return <<<'JSON_SECTION'
{"id":"x887vjl","columns":[{"id":"x7yox74","span":12,"widgets":[{"id":"ksllcyj","type":"video","props":{"url":"","autoplay":true,"framed":true,"caption":"","ratio":"16/9"},"style":{"anim":"up"}}],"style":{}}],"style":{"padT":8,"padB":40,"padL":20,"padR":20,"bg":"#FFFFFF","m":{"padT":2,"padB":26,"padL":12,"padR":12}},"maxW":940,"gap":32,"name":"Video (paste your YouTube link)"}
JSON_SECTION;
    }
};
