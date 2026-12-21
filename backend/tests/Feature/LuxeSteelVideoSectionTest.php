<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Migration 2026_12_16_000200 adds an (empty) video section after the hero of the live landing page, once, keeping history. */
class LuxeSteelVideoSectionTest extends TestCase
{
    use RefreshDatabase;

    private function page(array $content): string
    {
        $id = (string) Str::uuid();
        DB::table('landing_pages')->insert([
            'id' => $id, 'slug' => 'shoe-organizer-rack', 'title' => 'Shoe rack', 'template_key' => 'luxesteel', 'mode' => 'builder',
            'status' => 'published', 'content' => json_encode($content), 'created_at' => '2026-12-14 10:00:00', 'updated_at' => '2026-12-14 10:00:00',
        ]);

        return $id;
    }

    private function sections(string $id): array
    {
        return json_decode(DB::table('landing_pages')->where('id', $id)->value('content'), true)['sections'];
    }

    public function test_inserts_the_video_section_after_the_hero_once_and_keeps_the_old_version(): void
    {
        $id = $this->page(['v' => 2, 'sections' => [['id' => 'bar', 'columns' => [], 'style' => []], ['id' => 'hero', 'columns' => [], 'style' => ['deco' => 'hero']], ['id' => 'next', 'columns' => [], 'style' => []]]]);
        $m = require database_path('migrations/2026_12_16_000200_add_video_section_to_luxesteel_page.php');
        $m->up();

        $s = $this->sections($id);
        $this->assertSame(['bar', 'hero'], [$s[0]['id'], $s[1]['id']]);
        $this->assertSame('video', $s[2]['columns'][0]['widgets'][0]['type']);
        $this->assertSame('', $s[2]['columns'][0]['widgets'][0]['props']['url']);
        $this->assertSame('next', $s[3]['id']);
        $this->assertSame(2, DB::table('landing_page_revisions')->where('page_id', $id)->count());

        $m->up();
        $this->assertCount(4, $this->sections($id));
    }

    public function test_leaves_a_page_alone_when_it_has_a_video_or_no_hero(): void
    {
        $withVideo = $this->page(['v' => 2, 'sections' => [['id' => 'h', 'style' => ['deco' => 'hero'], 'columns' => [['widgets' => [['type' => 'video']]]]]]]);
        $m = require database_path('migrations/2026_12_16_000200_add_video_section_to_luxesteel_page.php');
        $m->up();
        $this->assertCount(1, $this->sections($withVideo));
        $this->assertSame(0, DB::table('landing_page_revisions')->count());
    }
}
