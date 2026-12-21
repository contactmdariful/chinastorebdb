<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/** Port of supabase/functions/generate-sitemap. Also served at /sitemap.xml (the address robots.txt names). */
final class GenerateSitemap extends EdgeFunction
{
    private const SITE = 'https://chinastorebdb.com';

    public function handle(Request $request, string $subpath): Response
    {
        try {
            return response(self::xml(), 200, $this->cors() + ['Content-Type' => 'application/xml', 'Cache-Control' => 'public, max-age=3600']);
        } catch (\Throwable $e) {
            Log::error('GENERATE_SITEMAP_E01', ['error' => $e->getMessage()]);

            return response('Error generating sitemap', 500, $this->cors());
        }
    }

    public static function xml(): string
    {
        $day = fn ($v) => $v ? substr((string) $v, 0, 10) : null; // stored in UTC: same day as toISOString().split('T')[0]
        $now = gmdate('Y-m-d');
        $e = [[self::SITE.'/', $now, 'daily', '1.0']];
        // the page shown on "/" is listed once, as "/"
        $home = LandingPages::homeSlug();
        foreach (DB::table('landing_pages')->whereNull('deleted_at')->orderBy('created_at')->get() as $lp) {
            if (LandingPages::isLive($lp) && ! $lp->noindex && $lp->slug !== $home) {
                $e[] = [self::SITE.'/lp/'.$lp->slug, $day($lp->updated_at), 'weekly', '0.8'];
            }
        }
        foreach (DB::table('static_pages')->where('is_published', 1)->whereNotNull('slug')->where('slug', '!=', '')->orderBy('created_at')->get(['slug', 'updated_at']) as $pg) {
            $e[] = [self::SITE.'/page/'.$pg->slug, $day($pg->updated_at), 'monthly', '0.4'];
        }
        $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">";
        foreach ($e as [$loc, $lastmod, $freq, $prio]) {
            $xml .= "\n  <url>\n    <loc>$loc</loc>".($lastmod ? "\n    <lastmod>$lastmod</lastmod>" : '')
                ."\n    <changefreq>$freq</changefreq>\n    <priority>$prio</priority>\n  </url>";
        }

        return $xml."\n</urlset>";
    }
}
