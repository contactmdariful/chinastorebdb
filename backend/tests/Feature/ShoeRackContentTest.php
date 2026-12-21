<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The owner-approved shoe rack content move (migration 2026_12_09_000200) runs once and keeps a backup. */
class ShoeRackContentTest extends TestCase
{
    use RefreshDatabase;

    public function test_moves_offer_and_faq_out_of_the_description_once(): void
    {
        Storage::fake('local');
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $id = (string) Str::uuid();
        $desc = '<h2>কেন?</h2><p>স্টিল</p><hr><h3>🎁 এখনকার অফার</h3><p>সাশ্রয় ৳১,৫০০</p><hr><h3>সাধারণ প্রশ্ন (FAQ)</h3><p>ফ্রি</p>';
        DB::table('products')->insert(['id' => $id, 'name_en' => 'Rack', 'slug' => 'zabely-luxesteel-shoe-organizer-rack', 'price' => 2999, 'description_html' => $desc]);
        $migration = require database_path('migrations/2026_12_09_000200_shoe_rack_page_content.php');
        $migration->up();

        $p = DB::table('products')->where('id', $id)->first();
        $this->assertSame('<h2>কেন?</h2><p>স্টিল</p>', $p->description_html);
        $this->assertCount(5, json_decode($p->highlights, true));
        $this->assertStringContainsString('জোড়া লাগানো অবস্থায় আসে', $p->faqs);
        $this->assertSame(6, DB::table('product_specifications')->where('product_id', $id)->count());
        $this->assertSame(2, (int) DB::table('storefront_revision')->value('rev'));
        $this->assertCount(1, Storage::disk('local')->files('backups'));
        $this->assertSame($desc, Storage::disk('local')->get(Storage::disk('local')->files('backups')[0]));

        // Second run: nothing changes (the owner may have edited by then).
        DB::table('products')->where('id', $id)->update(['description_html' => 'edited']);
        $migration->up();
        $this->assertSame('edited', DB::table('products')->where('id', $id)->value('description_html'));
        $this->assertSame(6, DB::table('product_specifications')->where('product_id', $id)->count());
    }
}
