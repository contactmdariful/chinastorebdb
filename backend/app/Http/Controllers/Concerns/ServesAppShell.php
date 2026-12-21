<?php

namespace App\Http\Controllers\Concerns;

use App\Support\Rest\Policy;
use App\Support\Rest\QueryRunner;
use App\Support\Rest\RestRequest;
use Illuminate\Support\Facades\Cache;

/** Shared by the pages Laravel serves itself (home, product): the app shell, public reads, a page's code files. */
trait ServesAppShell
{
    /**
     * The saved theme inside the page itself: the shell's <link href="/theme-vars"> becomes an inline <style> (no extra
     * request), and a dark theme gets its class on <html>, so the first paint already has the real colours and fonts.
     */
    protected function withTheme(string $html): string
    {
        try {
            $c = \App\Support\Theme\ThemeCss::config();
            $style = '<style id="zb-theme">'.\App\Support\Theme\ThemeCss::css($c).'</style>';
            $count = 0;
            $html = preg_replace('#<link rel="stylesheet" href="/theme-vars"\s*/?>#', $style, $html, 1, $count);
            $inject = fn (string $h, string $tag) => ($pos = stripos($h, '</head>')) === false ? $h : substr($h, 0, $pos).$tag.substr($h, $pos);
            if ($count === 0) {
                $html = $inject($html, $style);
            }
            // The same site settings the app would fetch (logo, announcement bar, shipping…), so nothing waits for that request.
            $rev = (int) \Illuminate\Support\Facades\DB::table('storefront_revision')->where('id', 1)->value('rev');
            $rows = Cache::remember('settings-boot:v1:'.$rev, 600, fn () => $this->read('site_settings', ['select' => 'key,value', 'order' => 'key.asc']));
            $json = json_encode(['rows' => $rows, 'ts' => (int) round(microtime(true) * 1000)],
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_PRESERVE_ZERO_FRACTION);
            if ($json !== false) {
                $html = $inject($html, '<script id="__SETTINGS_BOOTSTRAP__" type="application/json">'.$json.'</script>');
            }
            if (\App\Support\Theme\ThemeCss::dark($c)) {
                $html = preg_replace('/<html\b/i', '<html class="dark"', $html, 1);
            }
        } catch (\Throwable) {
            // the app still applies the theme itself
        }

        return $html;
    }

    /** The built app shell (never a prerendered snapshot of another page). */
    protected function shell(): ?string
    {
        foreach (['__app-shell.html', 'index.html'] as $file) {
            $path = public_path($file);
            if (is_file($path)) {
                $html = (string) file_get_contents($path);
                if ($file === 'index.html' && str_contains($html, 'data-prerendered')) {
                    continue;
                }

                return $html;
            }
        }

        return null;
    }

    /**
     * The visitor's country (from their IP, the same lookup as /cdn-cgi/trace) and, on a product page, the product
     * being viewed — placed at the top of <head> so the Meta Pixel snippet can send PageView and ViewContent while
     * the HTML is still parsing, without waiting for a region request or for the app. Per visitor; never cached.
     */
    protected function withTrackingHints(string $html, ?array $view = null): string
    {
        try {
            $req = request();
            // CloudflareClientIp has already made the visitor's IP the request IP, and only for requests that
            // really come from Cloudflare; reading the header here would believe one sent straight to the server.
            $ip = (string) $req->ip();
            $cc = \App\Support\Geo\GeoCountry::of($ip);
            $js = '';
            if ($cc !== null && preg_match('/^[A-Z]{2}$/', $cc)) {
                $js .= 'window.__zbGeo="'.$cc.'";';
            }
            // The Pixel of Admin → Settings → Meta for the early page script, so changing the Pixel there changes
            // it everywhere (it was written into index.html, and kept firing the old Pixel after a change).
            if ($pixel = self::browserPixelId()) {
                $js .= 'window.__zbPixel="'.$pixel.'";';
            }
            if ($view !== null) {
                $js .= 'window.__zbView='.json_encode($view, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT).';';
            }

            return $js === '' ? $html : $this->afterCharset($html, '<script>'.$js.'</script>');
        } catch (\Throwable) {
            return $html;
        }
    }

    /** The configured Pixel when the browser Pixel is on, else null (then the early script stays silent). */
    protected static function browserPixelId(): ?string
    {
        $raw = \Illuminate\Support\Facades\DB::table('site_settings')->where('key', 'meta_tracking_config')->value('value');
        $c = is_string($raw) ? json_decode($raw, true) : null;
        if (! is_array($c) || (($c['browser_pixel_enabled'] ?? null) !== true && ($c['phase2_enabled'] ?? null) !== true)) {
            return null;
        }
        $id = (string) ($c['pixel_id'] ?? '');

        return preg_match('/^\d{5,30}$/', $id) ? $id : null;
    }

    /**
     * The ad click ID as Meta's _fbc cookie, set by the server on the landing page itself (fb.1.<ms>.<fbclid>, 90 days),
     * so every later event of this visitor carries it even if the page script never runs. The value is kept exactly.
     */
    protected function withClickCookie(\Symfony\Component\HttpFoundation\Response $response): \Symfony\Component\HttpFoundation\Response
    {
        try {
            $req = request();
            $id = $req->query('fbclid');
            $host = strtolower($req->getHost());
            if (! is_string($id) || ! preg_match('/^[A-Za-z0-9_-]{1,500}$/', $id) || ! in_array($host, ['chinastorebdb.com', 'www.chinastorebdb.com'], true)) {
                return $response;
            }
            $current = (string) $req->cookies->get('_fbc', '');
            if (preg_match('/^fb\.1\.\d{13}\.(.+)$/', $current, $m) && $m[1] === $id) {
                return $response; // same click already stored
            }
            $ms = (int) floor(microtime(true) * 1000);
            $response->headers->setCookie(\Symfony\Component\HttpFoundation\Cookie::create('_fbc', "fb.1.$ms.$id", time() + 90 * 86400, '/', 'chinastorebdb.com', true, false, true, 'lax'));
        } catch (\Throwable) {
            // tracking only
        }

        return $response;
    }

    /** An anonymous /rest/v1 read (same access rules and response shape as the app's own request). */
    protected function read(string $table, array $query): array
    {
        $req = RestRequest::fromQueryString(http_build_query($query, '', '&', PHP_QUERY_RFC3986));
        $runner = new QueryRunner(new Policy(null), $req);

        return $runner->read($table, RestRequest::parseSelect($req->select), false)['rows'];
    }

    /** A lazy page's own code files (by its manifest name), minus what the entry already loads. */
    protected function pageChunks(string $name): array
    {
        return Cache::remember('page-chunks:'.$name.':'.@filemtime(public_path('.vite/manifest.json')), 3600, function () use ($name) {
            $manifest = json_decode((string) @file_get_contents(public_path('.vite/manifest.json')), true);
            if (! is_array($manifest)) {
                return [];
            }
            $key = null;
            foreach ($manifest as $k => $m) {
                if (($m['name'] ?? '') === $name && ! empty($m['isDynamicEntry'])) {
                    $key = $k;
                    break;
                }
            }
            if ($key === null || ! isset($manifest[$key]['file'])) {
                return [];
            }
            $entryImports = [];
            foreach ($manifest as $m) {
                if (! empty($m['isEntry'])) {
                    $entryImports = array_merge($entryImports, [$m['file']], array_map(fn ($k) => $manifest[$k]['file'] ?? '', $m['imports'] ?? []));
                }
            }
            $files = [$manifest[$key]['file']];
            foreach ($manifest[$key]['imports'] ?? [] as $k) {
                if (isset($manifest[$k]['file'])) {
                    $files[] = $manifest[$k]['file'];
                }
            }

            return array_values(array_diff(array_unique($files), $entryImports));
        });
    }

    /** A deploy-made first-screen snapshot, only while its basis still equals today's data. */
    protected function snapshotFile(string $file, array $basis): ?string
    {
        $path = public_path('__snapshots/'.$file);
        if (! is_file($path)) {
            return null;
        }
        $snap = json_decode((string) file_get_contents($path), true);
        if (! is_array($snap) || ! is_string($snap['html'] ?? null) || ! is_array($snap['basis'] ?? null)) {
            return null;
        }
        $now = json_decode(json_encode($basis, JSON_PRESERVE_ZERO_FRACTION), true);

        return $snap['basis'] == $now ? $snap['html'] : null;
    }

    /**
     * The app's stylesheet written into the page instead of linked: the browser can paint the first screen
     * (snapshot) without waiting for one more request (PageSpeed "render-blocking resource"). ~26 KB gzip.
     */
    protected function inlineStylesheet(string $html): string
    {
        return preg_replace_callback('#<link rel="stylesheet" crossorigin href="/(assets/[A-Za-z0-9_.-]+\.css)">#', function ($m) {
            $path = public_path($m[1]);
            $css = is_file($path) ? Cache::remember('inline-css:'.$m[1], 86400, fn () => (string) file_get_contents($path)) : '';

            return ($css === '' || str_contains($css, '</style')) ? $m[0] : '<style data-inline-css="/'.$m[1].'">'.$css.'</style>';
        }, $html, 1) ?? $html;
    }

    /**
     * The app's code at low network priority: on a slow phone the photo (the largest paint) and the
     * prerendered first screen come before the code that replaces them (PageSpeed counts high-priority
     * downloads that start before the first paint).
     */
    protected function codeAtLowPriority(string $html): string
    {
        $html = preg_replace('#<script type="module" crossorigin src="#', '<script type="module" crossorigin fetchpriority="low" src="', $html) ?? $html;

        return preg_replace('#<link rel="modulepreload" crossorigin href="#', '<link rel="modulepreload" crossorigin fetchpriority="low" href="', $html) ?? $html;
    }

    /**
     * With a prerendered first screen: the app's code starts downloading once the screen's main photo has
     * loaded and painted (or 2.5 s), so on a slow phone the photo gets the whole connection and paints first (PageSpeed
     * LCP). The snapshot is on screen meanwhile; the app then replaces it as before (snapshotHandoff.ts).
     */
    protected function startAppAfterMainPhoto(string $html): string
    {
        $files = [];
        $html = preg_replace_callback('#<script type="module" crossorigin(?: fetchpriority="low")? src="(/assets/[^"]+\.js)"></script>#', function ($m) use (&$files) {
            $files['entry'] = $m[1];

            return '';
        }, $html, 1) ?? $html;
        if (! isset($files['entry'])) {
            return $html;
        }
        $preloads = [];
        $html = preg_replace_callback('#<link rel="modulepreload" crossorigin(?: fetchpriority="low")? href="(/assets/[^"]+\.js)">#', function ($m) use (&$preloads) {
            $preloads[] = $m[1];

            return '';
        }, $html) ?? $html;
        $js = json_encode(['entry' => $files['entry'], 'preloads' => array_values(array_unique($preloads))], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);
        $loader = '<script data-app-loader>(function(c){var d=document,s=false;function go(){if(s)return;s=true;'
            .'c.preloads.forEach(function(h){var l=d.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;d.head.appendChild(l)});'
            .'var t=d.createElement("script");t.type="module";t.crossOrigin="";t.src=c.entry;d.body.appendChild(t)}'
            .'var i=d.querySelector(\'#root img[fetchpriority="high"]\');if(!i||i.complete){go();return}'
            .'function painted(){requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(go,100)})})}'
            .'i.addEventListener("load",painted,{once:true});i.addEventListener("error",go,{once:true});setTimeout(go,2500)})('.$js.');</script>';
        $pos = strripos($html, '</body>');

        return $pos === false ? $html.$loader : substr($html, 0, $pos).$loader.substr($html, $pos);
    }

    /**
     * Puts the photo preload right after <meta name="viewport"> (else after <meta charset>): early, so it
     * starts before CSS and app code, but after the viewport tag — before it, the browser's preload scanner
     * sizes images for a 980 px desktop page and downloads a second, much larger copy on phones.
     */
    protected function afterCharset(string $html, string $tag): string
    {
        if ($tag === '') {
            return $html;
        }
        foreach (['/<meta name="viewport"[^>]*>/i', '/<meta charset="[^"]*"\s*\/?>/i'] as $re) {
            if (preg_match($re, $html, $m, PREG_OFFSET_CAPTURE)) {
                $at = $m[0][1] + strlen($m[0][0]);

                return substr($html, 0, $at).$tag.substr($html, $at);
            }
        }

        return $html;
    }
}
