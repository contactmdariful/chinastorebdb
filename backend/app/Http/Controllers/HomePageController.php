<?php

namespace App\Http\Controllers;

use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * "/": the React shell with the first screen already inside it (Dec 2026, PageSpeed).
 *
 * Before, a phone saw nothing until the app's code had downloaded and run, then the app asked for the
 * banners, then the banner photo started (~2 s late). Now this page carries:
 *  - the active banners (same columns and shape as the app's own request) for the app's first frame;
 *  - a high-priority preload of the first banner photo, sized like the hero (phone photo on phones);
 *  - modulepreload hints for the home page's code;
 *  - a deploy-made snapshot of the header and hero (frontend/scripts/snapshot-products.mjs), only while
 *    the banners and site settings are still exactly the ones it was made with.
 * Cached per storefront revision (any banner or settings change starts a new cache).
 */
class HomePageController extends Controller
{
    use Concerns\ServesAppShell;

    /** Must match useBanners() in frontend/src/hooks/useSettings.ts. */
    public const BANNER_SELECT = 'id,title_en,subtitle_en,image_url,mobile_image_url,link_url,sort_order,is_active,created_at,updated_at';

    public function show(): \Symfony\Component\HttpFoundation\Response
    {
        $shell = $this->shell();
        if ($shell === null) {
            abort(404);
        }
        try {
            $rev = (int) DB::table('storefront_revision')->where('id', 1)->value('rev');
            $data = Cache::remember('home-page:v1:'.$rev, 600, fn () => $this->load());
            $html = $this->render($shell, $data);
        } catch (Throwable $e) {
            report($e);
            $html = $shell;
        }

        $html = $this->withTheme($this->withTrackingHints($html));

        return $this->withClickCookie(response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']));
    }

    private function load(): array
    {
        return [
            'banners' => $this->read('banners', ['select' => self::BANNER_SELECT, 'is_active' => 'eq.true', 'order' => 'sort_order.asc']),
            'settings' => $this->read('site_settings', ['select' => 'key,value', 'order' => 'key.asc']),
            'menus' => $this->read('menu_items', ['select' => 'id,menu_id,title_en,url,parent_id,sort_order,is_active', 'is_active' => 'eq.true', 'order' => 'sort_order.asc,id.asc']),
        ];
    }

    /** What the home snapshot shows (header and hero); basisOfHome() in snapshot-products.mjs builds the same. */
    public static function basis(array $data): array
    {
        return ['banners' => $data['banners'] ?? [], 'settings' => $data['settings'] ?? [], 'menus' => $data['menus'] ?? []];
    }

    private function render(string $html, array $data): string
    {
        $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $banners = $data['banners'] ?? [];
        $head = '';
        foreach ($this->pageChunks('Index') as $chunk) {
            $head .= '<link rel="modulepreload" crossorigin href="/'.$e($chunk).'">';
        }
        $json = json_encode(['banners' => $banners, 'ts' => (int) round(microtime(true) * 1000)],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_PRESERVE_ZERO_FRACTION);
        $head .= '<script id="__HOMEPAGE_BOOTSTRAP__" type="application/json">'.$json.'</script>';
        $pos = stripos($html, '</head>');
        $html = $pos === false ? $html : substr($html, 0, $pos).$head.substr($html, $pos);

        $snap = $this->snapshotFile('home.json', self::basis($data));
        if ($snap !== null && str_contains($html, '<div id="root"></div>')) {
            $html = str_replace('<div id="root"></div>', '<div id="root">'.$snap.'</div>', $html);
            $html = preg_replace('/<html\b/i', '<html data-prerender-path="/"', $html, 1);
            $html = $this->startAppAfterMainPhoto($html);
        }

        return $this->afterCharset($this->codeAtLowPriority($this->inlineStylesheet($html)), $this->bannerPreload($banners));
    }

    /** Same URLs, srcset and sizes as HeroBanner's first slide, so the browser reuses this download. */
    private function bannerPreload(array $banners): string
    {
        $first = $banners[0]['image_url'] ?? null;
        if (! $first) {
            return '';
        }
        $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $phone = count($banners) > 0 && count(array_filter($banners, fn ($b) => ! empty($b['mobile_image_url']))) === count($banners);
        $tag = function (string $url, array $widths, string $sizes, ?string $media, int $fallbackWidth) use ($e) {
            $one = fn (int $w) => str_contains($url, '/storage/v1/object/public/')
                ? str_replace('/storage/v1/object/public/', '/storage/v1/render/image/public/', strtok($url, '?')).'?width='.$w.'&quality=80&resize=contain'
                : $url;
            $srcset = str_contains($url, '/storage/v1/object/public/') ? implode(', ', array_map(fn ($w) => $one($w).' '.$w.'w', $widths)) : '';

            return '<link rel="preload" as="image" href="'.$e($one($fallbackWidth)).'"'
                .($srcset !== '' ? ' imagesrcset="'.$e($srcset).'" imagesizes="'.$e($sizes).'"' : '')
                .($media ? ' media="'.$e($media).'"' : '').' fetchpriority="high" data-hero-preload="true">';
        };
        if ($phone) {
            return $tag((string) $banners[0]['mobile_image_url'], [480, 768, 1080], '100vw', '(max-width: 639px)', 768)
                .$tag((string) $first, [768, 1200, 1600], '(min-width: 1280px) 1216px, 100vw', '(min-width: 640px)', 1200);
        }

        return $tag((string) $first, [480, 768, 1200, 1600], '(min-width: 1280px) 1216px, 100vw', null, 1200);
    }
}
