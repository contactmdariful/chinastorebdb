<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class BrandIconTest extends TestCase
{
    use RefreshDatabase;

    private function dims($res): array
    {
        $info = getimagesizefromstring((string) file_get_contents($res->baseResponse->getFile()->getPathname()));

        return [$info[0], $info[1], $info['mime']];
    }

    public function test_icons_follow_the_branding_favicon(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        // no setting yet: the default icon, made square
        $r = $this->get('/favicon.ico')->assertOk();
        $this->assertSame([48, 48, 'image/png'], $this->dims($r));

        // a wide image uploaded as favicon in Branding settings
        $im = imagecreatetruecolor(400, 100);
        ob_start();
        imagepng($im);
        Storage::disk('public')->put('branding/favicon/favicon-1.png', (string) ob_get_clean());
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'site_info',
            'value' => json_encode(['name_en' => 'Zabely', 'favicon_url' => 'https://chinastorebdb.com/storage/v1/object/public/branding/favicon/favicon-1.png'])]);

        $this->assertSame([192, 192, 'image/png'], $this->dims($this->get('/favicon.png')->assertOk()));
        $this->assertSame([180, 180, 'image/png'], $this->dims($this->get('/apple-touch-icon.png')->assertOk()));
        $this->assertSame([512, 512, 'image/png'], $this->dims($this->get('/pwa-512x512.png')->assertOk()));
        $this->get('/favicon.png')->assertHeader('Cache-Control', 'max-age=3600, public');

        // an outside address is passed on as is
        DB::table('site_settings')->where('key', 'site_info')->update(['value' => json_encode(['favicon_url' => 'https://cdn.example.com/f.png'])]);
        $this->get('/favicon.ico')->assertRedirect('https://cdn.example.com/f.png');
    }
}
