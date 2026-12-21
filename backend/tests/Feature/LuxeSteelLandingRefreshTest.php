<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The owner-approved LuxeSteel landing redesign (migration 2026_12_16_000100) swaps only the page content, keeps history, runs once. */
class LuxeSteelLandingRefreshTest extends TestCase
{
    use RefreshDatabase;

    private function page(string $slug, string $content, ?string $deleted = null): string
    {
        $id = (string) Str::uuid();
        DB::table('landing_pages')->insert([
            'id' => $id, 'slug' => $slug, 'title' => 'Shoe rack', 'product_id' => null, 'template_key' => 'luxesteel', 'mode' => 'builder',
            'status' => 'published', 'content' => $content, 'seo_title' => 'Keep me', 'deleted_at' => $deleted,
            'created_at' => '2026-12-14 10:00:00', 'updated_at' => '2026-12-14 10:00:00',
        ]);

        return $id;
    }

    public function test_replaces_content_keeps_other_fields_and_saves_the_old_version(): void
    {
        $old = '{"v":2,"theme":{},"sections":[{"id":"old"}]}';
        $id = $this->page('shoe-organizer-rack', $old);
        $migration = require database_path('migrations/2026_12_16_000100_refresh_luxesteel_landing_page.php');
        $migration->up();

        $row = DB::table('landing_pages')->where('id', $id)->first();
        $content = json_decode($row->content, true);
        $this->assertSame(2, $content['v']);
        $this->assertSame('hero', $content['sections'][1]['style']['deco']);
        $this->assertSame('countdown', $content['sections'][0]['columns'][0]['widgets'][0]['type']);
        $this->assertSame('Keep me', $row->seo_title);
        $this->assertSame('published', $row->status);
        $this->assertSame('luxesteel', $row->template_key);
        $this->assertSame(2, DB::table('landing_page_revisions')->where('page_id', $id)->count());
        $ids = DB::table('landing_page_revisions')->where('page_id', $id)->pluck('content')->map(fn ($c) => json_decode($c, true)['sections'][0]['id'])->all();
        $this->assertContains('old', $ids);

        // Second run changes nothing (the owner may have edited the new design by then).
        $edited = json_decode($row->content, true);
        $edited['theme']['accent'] = '#000000';
        DB::table('landing_pages')->where('id', $id)->update(['content' => json_encode($edited)]);
        $migration->up();
        $this->assertSame('#000000', json_decode(DB::table('landing_pages')->where('id', $id)->value('content'), true)['theme']['accent']);
        $this->assertSame(2, DB::table('landing_page_revisions')->where('page_id', $id)->count());
    }

    public function test_skips_a_missing_or_trashed_page_and_other_pages(): void
    {
        $other = $this->page('other-page', '{"v":2,"sections":[]}');
        $trashed = $this->page('shoe-organizer-rack', '{"v":2,"sections":[]}', '2026-12-15 00:00:00');
        $migration = require database_path('migrations/2026_12_16_000100_refresh_luxesteel_landing_page.php');
        $migration->up();

        $this->assertSame([], json_decode(DB::table('landing_pages')->where('id', $other)->value('content'), true)['sections']);
        $this->assertSame([], json_decode(DB::table('landing_pages')->where('id', $trashed)->value('content'), true)['sections']);
        $this->assertSame(0, DB::table('landing_page_revisions')->count());
    }
}
