<?php

namespace App\Http\Controllers;

use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * /product/{slug}: the React page shell with the product already inside it.
 *
 * Visitors from a Facebook ad land here first. Before, the browser had to download and run the app, then ask
 * for the product, then for its photo — the photo started at ~3.7 s on a phone. Now this page carries:
 *  - the product as it is in the database right now (same columns and shape as the app's own request), so the
 *    app paints the page on its first frame with no product request;
 *  - a high-priority preload of the first photo (sized for phones), so it downloads while the app loads;
 *  - modulepreload hints for the product page's code;
 *  - the product's title, description, image and URL for link previews (Facebook does not run JavaScript).
 * Public columns only: the same anonymous access rules as /rest/v1 (cost price is never readable).
 * Cached per storefront revision (any product, price, stock or settings change starts a new cache).
 */
class ProductPageController extends Controller
{
    use Concerns\ServesAppShell;

    /** Must match PRODUCT_DETAIL_SELECT in frontend/src/lib/productDetailQuery.ts (a frontend test checks it). */
    public const SELECT = 'id, name_en, slug, description_en, description_html, short_description, price, compare_price,
        sku, video_url, is_active, is_featured, free_shipping, brand_id, created_at, updated_at,
        offer_ends_at, warranty_text, warranty_terms, faqs, highlights, quantity_tiers, cross_sell_ids,
        product_images (id, product_id, image_url, alt_text, sort_order, created_at),
        product_variants (id, product_id, size_id, color_id, stock, sku_suffix, image_url, created_at,
          size:sizes(id, name, sort_order, is_active, created_at),
          color:colors(id, name, hex_code, is_active, created_at)),
        product_categories (category_id, categories (id, name_en, slug, type, parent_id,
          image_url, is_active, sort_order, created_at, updated_at)),
        product_specifications (id, product_id, spec_key, spec_value, sort_order, created_at),
        brand:brands (id, name, slug)';

    /** Same as the gallery's first photo on a phone (ProductGallery GALLERY_WIDTHS / GALLERY_SIZES). */
    private const WIDTHS = [400, 600, 720, 900];

    private const SIZES = '(max-width: 768px) calc(100vw - 24px), 50vw';

    public function show(string $slug): \Symfony\Component\HttpFoundation\Response
    {
        $shell = $this->shell();
        if ($shell === null) {
            abort(404);
        }
        try {
            $rev = (int) DB::table('storefront_revision')->where('id', 1)->value('rev');
            $data = Cache::remember('product-page:v2:'.$rev.':'.sha1($slug), 600, fn () => $this->load($slug) ?? false);
            $html = $data ? $this->render($shell, $slug, $data) : $shell;
            $p = $data ? $data['row'] : null;
            $html = $this->withTrackingHints($html, $p ? ['id' => (string) $p['id'], 'name' => (string) ($p['name_en'] ?? ''),
                'price' => (float) $p['price'], 'path' => '/product/'.rawurlencode($slug)] : null);
        } catch (Throwable $e) {
            report($e);
            $html = $shell; // the app still loads the product itself
        }

        $html = $this->withTheme($html);

        return $this->withClickCookie(response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']));
    }

    /** @return array{row: array, colors: array}|null */
    private function load(string $slug): ?array
    {
        $rows = $this->read('products', [
            'select' => preg_replace('/\s+/', ' ', self::SELECT),
            'slug' => 'eq.'.$slug,
            'is_active' => 'eq.true',
            'limit' => '1',
        ]);
        if (! $rows) {
            return null;
        }

        return [
            'row' => $rows[0],
            'colors' => $this->read('colors', ['select' => '*', 'is_active' => 'eq.true', 'order' => 'name.asc']),
            'settings' => $this->read('site_settings', ['select' => 'key,value', 'order' => 'key.asc']),
        ];
    }

    private function render(string $html, string $slug, array $data): string
    {
        $p = $data['row'];
        $origin = rtrim((string) config('app.url', 'https://chinastorebdb.com'), '/');
        $url = $origin.'/product/'.rawurlencode($slug);
        $name = (string) ($p['name_en'] ?? '');
        $title = str_ends_with($name, 'ChinaStoreBD') ? $name : $name.' | ChinaStoreBD';
        $desc = trim(preg_replace('/\s+/', ' ', strip_tags((string) ($p['short_description'] ?: $p['description_html'] ?: $p['description_en'] ?: $name))));
        $desc = mb_substr($desc, 0, 300);
        $images = $p['product_images'] ?? [];
        usort($images, fn ($a, $b) => ($a['sort_order'] ?? 0) <=> ($b['sort_order'] ?? 0));
        $first = $images[0]['image_url'] ?? null;
        $e = fn (string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

        // <title>, description, canonical and link-preview tags
        $html = preg_replace('#<title>.*?</title>#s', '<title>'.$e($title).'</title>', $html, 1);
        $meta = [
            '#<meta name="description" content="[^"]*"\s*/?>#' => '<meta name="description" content="'.$e($desc).'">',
            '#<meta property="og:type" content="[^"]*"\s*/?>#' => '<meta property="og:type" content="product" />',
            '#<meta property="og:url" content="[^"]*"\s*/?>#' => '<meta property="og:url" content="'.$e($url).'" />',
            '#<meta property="og:title" content="[^"]*"\s*/?>#' => '<meta property="og:title" content="'.$e($title).'" />',
            '#<meta property="og:description" content="[^"]*"\s*/?>#' => '<meta property="og:description" content="'.$e($desc).'" />',
            '#<meta name="twitter:title" content="[^"]*"\s*/?>#' => '<meta name="twitter:title" content="'.$e($title).'" />',
            '#<meta name="twitter:description" content="[^"]*"\s*/?>#' => '<meta name="twitter:description" content="'.$e($desc).'" />',
            '#<link rel="canonical" href="[^"]*"\s*/?>#' => '<link rel="canonical" href="'.$e($url).'" />',
        ];
        if ($first) {
            $meta['#<meta property="og:image" content="[^"]*"\s*/?>#'] = '<meta property="og:image" content="'.$e($first).'" />';
            $meta['#<meta name="twitter:image" content="[^"]*"\s*/?>#'] = '<meta name="twitter:image" content="'.$e($first).'" />';
        }
        foreach ($meta as $pattern => $replacement) {
            $html = preg_replace($pattern, $replacement, $html, 1);
        }

        $head = '';
        $preload = '';
        // First photo: the gallery shows it first unless the product has a video.
        if ($first && empty($p['video_url']) && str_contains($first, '/storage/v1/object/public/')) {
            $render = fn (int $w) => str_replace('/storage/v1/object/public/', '/storage/v1/render/image/public/', strtok($first, '?')).'?width='.$w.'&quality=75&resize=contain';
            $srcset = implode(', ', array_map(fn ($w) => $render($w).' '.$w.'w', self::WIDTHS));
            $preload = '<link rel="preload" as="image" href="'.$e($render(600)).'" imagesrcset="'.$e($srcset).'" imagesizes="'.$e(self::SIZES).'" fetchpriority="high" data-product-image-preload="true">';
        }
        foreach ($this->pageChunks('ProductDetail') as $chunk) {
            $head .= '<link rel="modulepreload" crossorigin href="/'.$e($chunk).'">';
        }
        $payload = ['slug' => $slug, 'row' => $p, 'colors' => $data['colors'], 'ts' => (int) round(microtime(true) * 1000), 'source' => 'server'];
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_PRESERVE_ZERO_FRACTION);
        $head .= '<script id="__PRODUCT_BOOTSTRAP__" type="application/json">'.$json.'</script>';

        $pos = stripos($html, '</head>');
        $html = $pos === false ? $html : substr($html, 0, $pos).$head.substr($html, $pos);

        // First-screen snapshot (made at deploy): only while it still shows exactly today's product and settings.
        $snap = $this->snapshot($slug, $p, $data['settings'] ?? []);
        if ($snap !== null && str_contains($html, '<div id="root"></div>')) {
            $html = str_replace('<div id="root"></div>', '<div id="root">'.$snap.'</div>', $html);
            $html = preg_replace('/<html\b/i', '<html data-prerender-path="'.$e('/product/'.$slug).'"', $html, 1);
            $html = $this->startAppAfterMainPhoto($html);
        }

        $html = $this->codeAtLowPriority($this->inlineStylesheet($html));

        // The photo preload goes right after <meta name="viewport"> (see afterCharset).
        $html = $this->afterCharset($html, $preload);

        return $html;
    }

    /** The snapshot's HTML when its basis equals the current product and site settings (see basisOf() in snapshot-products.mjs). */
    private function snapshot(string $slug, array $row, array $settings): ?string
    {
        return $this->snapshotFile('product/'.rawurlencode($slug).'.json', self::basis($row, $settings));
    }

    /** What a snapshot shows: the product (stock as in/out only) and every site setting. */
    public static function basis(array $row, array $settings): array
    {
        $images = $row['product_images'] ?? [];
        usort($images, fn ($a, $b) => ($a['sort_order'] ?? 0) <=> ($b['sort_order'] ?? 0));
        $variants = array_map(fn ($v) => ['id' => $v['id'] ?? null, 'in_stock' => (float) ($v['stock'] ?? 0) > 0,
            'color' => $v['color']['name'] ?? null, 'size' => $v['size']['name'] ?? null], $row['product_variants'] ?? []);
        unset($row['product_variants'], $row['product_images'], $row['updated_at']);
        $row['images'] = array_map(fn ($i) => $i['image_url'] ?? null, $images);
        $row['variants'] = $variants;

        return ['product' => $row, 'settings' => $settings];
    }
}
