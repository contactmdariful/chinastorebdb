<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/generate-product-feed: Google Merchant feed (RSS 2.0 XML, or tab-separated
 * with ?format=csv). Only real data: products without slug, price or image are skipped.
 */
final class GenerateProductFeed extends EdgeFunction
{
    private const SITE = 'https://chinastorebdb.com';

    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma'] + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        try {
            $rows = self::rows();
            if (strtolower((string) ($request->query('format') ?: 'xml')) === 'csv') {
                $cols = ['id', 'title', 'description', 'link', 'image_link', 'additional_image_link', 'availability', 'price', 'sale_price', 'brand', 'condition', 'identifier_exists', 'mpn'];
                $out = implode("\t", $cols)."\n";
                $out .= implode("\n", array_map(fn ($r) => implode("\t", array_map(fn ($v) => preg_replace('/\t|\r|\n/', ' ', (string) $v), [
                    $r['id'], $r['title'], $r['description'], $r['link'], $r['image_link'], implode(',', $r['additional_image_link']), $r['availability'],
                    $r['price'], $r['sale_price'] ?? '', $r['brand'], 'new', 'no', $r['mpn'] ?? '',
                ])), $rows))."\n";

                return response($out, 200, $this->cors() + ['Content-Type' => 'text/tab-separated-values; charset=utf-8', 'Cache-Control' => 'public, max-age=3600']);
            }
            $x = fn ($v) => str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], (string) $v);
            $items = implode("\n", array_map(function ($r) use ($x) {
                $extra = implode("\n", array_map(fn ($u) => '      <g:additional_image_link>'.$x($u).'</g:additional_image_link>', $r['additional_image_link']));

                return "    <item>\n      <g:id>{$x($r['id'])}</g:id>\n      <g:title>{$x($r['title'])}</g:title>\n      <g:description>{$x($r['description'])}</g:description>\n"
                    ."      <g:link>{$x($r['link'])}</g:link>\n      <g:image_link>{$x($r['image_link'])}</g:image_link>"
                    .($extra !== '' ? "\n$extra" : '')
                    ."\n      <g:availability>{$r['availability']}</g:availability>\n      <g:price>{$r['price']}</g:price>"
                    .($r['sale_price'] ? "\n      <g:sale_price>{$r['sale_price']}</g:sale_price>" : '')
                    ."\n      <g:brand>{$x($r['brand'])}</g:brand>\n      <g:condition>new</g:condition>\n      <g:identifier_exists>no</g:identifier_exists>"
                    .($r['mpn'] ? "\n      <g:mpn>{$x($r['mpn'])}</g:mpn>" : '')."\n    </item>";
            }, $rows));
            $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss version=\"2.0\" xmlns:g=\"http://base.google.com/ns/1.0\">\n  <channel>\n"
                ."    <title>ChinaStoreBD Product Feed</title>\n    <link>".self::SITE."</link>\n"
                ."    <description>Real product data feed for Google Merchant Center.</description>\n$items\n  </channel>\n</rss>";

            return response($xml, 200, $this->cors() + ['Content-Type' => 'application/xml; charset=utf-8', 'Cache-Control' => 'public, max-age=3600']);
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage()], 500);
        }
    }

    public static function rows(): array
    {
        $products = DB::table('products as p')->leftJoin('brands as b', 'b.id', '=', 'p.brand_id')->where('p.is_active', 1)
            ->orderBy('p.created_at')->get(['p.id', 'p.slug', 'p.name_en', 'p.description_en', 'p.price', 'p.compare_price', 'p.sku', 'b.name as brand']);
        $images = DB::table('product_images')->whereIn('product_id', $products->pluck('id'))->orderByRaw('coalesce(sort_order, 0)')->orderBy('created_at')
            ->get(['product_id', 'image_url'])->groupBy('product_id');
        $stock = DB::table('product_variants')->whereIn('product_id', $products->pluck('id'))->groupBy('product_id')
            ->selectRaw('product_id, coalesce(sum(stock), 0) as s')->pluck('s', 'product_id');
        $rows = [];
        foreach ($products as $p) {
            if (! $p->slug || $p->price === null) {
                continue;
            }
            $imgs = ($images[$p->id] ?? collect())->pluck('image_url')->filter()->values()->all();
            if ($imgs === []) {
                continue;
            }
            $price = (float) $p->price;
            $compare = $p->compare_price !== null ? (float) $p->compare_price : 0.0;
            $discounted = $compare && $compare > $price;
            $desc = trim(preg_replace('/\s+/u', ' ', preg_replace('/<[^>]+>/', ' ', (string) ($p->description_en ?: $p->name_en))));
            $rows[] = [
                'id' => $p->sku ?: $p->id, 'title' => $p->name_en, 'description' => mb_substr($desc, 0, 5000),
                'link' => self::SITE.'/product/'.$p->slug, 'image_link' => $imgs[0], 'additional_image_link' => array_slice($imgs, 1, 10),
                'availability' => ((int) ($stock[$p->id] ?? 0)) > 0 ? 'in_stock' : 'out_of_stock',
                'price' => number_format($discounted ? $compare : $price, 2, '.', '').' BDT',
                'sale_price' => $discounted ? number_format($price, 2, '.', '').' BDT' : null,
                'brand' => $p->brand ?: 'ChinaStoreBD', 'mpn' => $p->sku ?: null,
            ];
        }

        return $rows;
    }
}
