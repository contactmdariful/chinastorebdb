<?php

namespace App\Http\Controllers;

use App\Functions\LandingPages;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * "/" (the page chosen in Admin → Landing pages) and /lp/{slug}: the app shell, with the landing page's product handed to the early Meta script (window.__zbView), so
 * PageView and ViewContent go out while the HTML is still parsing, exactly like a product page, and the ad click's
 * _fbc cookie is set by the server. The page itself is still loaded by the app.
 */
class LandingPageController extends Controller
{
    use Concerns\ServesAppShell;

    public function home(): \Symfony\Component\HttpFoundation\Response
    {
        try {
            $slug = LandingPages::homeSlug();
        } catch (Throwable $e) {
            report($e);
            $slug = null;
        }

        return $this->page($slug, '/');
    }

    public function show(string $slug): \Symfony\Component\HttpFoundation\Response
    {
        return $this->page($slug, '/lp/'.rawurlencode($slug));
    }

    /** A null slug ("/" with no page chosen) is the plain shell; the app then shows its placeholder. */
    private function page(?string $slug, string $path): \Symfony\Component\HttpFoundation\Response
    {
        $shell = $this->shell();
        if ($shell === null) {
            abort(404);
        }
        $html = $shell;
        $abCookie = null;
        try {
            $page = $slug !== null ? DB::table('landing_pages')->where('slug', $slug)->first() : null;
            if ($slug !== null && ! $page && ($moved = $this->movedTo('/lp/'.$slug))) {
                return $moved;
            }
            // A/B test: each visitor is put on one side once (cookie) and stays there. ?ab=off shows this page itself.
            if ($page && request()->query('ab') !== 'off' && ($target = LandingPages::abTarget($page))) {
                $name = 'zb_ab_'.substr(md5($slug.'|'.$target.'|'.($page->ab_started_at ?? '')), 0, 10);
                $side = request()->cookie($name);
                if ($side !== 'a' && $side !== 'b') {
                    $side = random_int(1, 100) <= (int) ($page->ab_share ?? 50) ? 'b' : 'a';
                }
                $abCookie = \Symfony\Component\HttpFoundation\Cookie::create($name, $side, time() + 60 * 86400, '/', null, request()->isSecure(), true, false, 'lax');
                if ($side === 'b') {
                    $qs = request()->getQueryString();
                    $to = '/lp/'.rawurlencode($target).($qs ? '?'.$qs : '');
                    $r = redirect($to, 302)->withHeaders(['Cache-Control' => 'no-store']);
                    $r->headers->setCookie($abCookie);

                    return $this->withClickCookie($r);
                }
            }
            $view = null;
            if ($page && LandingPages::isLive($page) && $page->product_id) {
                $p = DB::table('products')->where('id', $page->product_id)->first(['id', 'name_en', 'price']);
                if ($p) {
                    $view = ['id' => (string) $p->id, 'name' => (string) ($p->name_en ?? ''), 'price' => (float) $p->price, 'path' => $path];
                }
            }
            $html = $this->withTheme($this->withTrackingHints($shell, $view));
            if ($slug !== null) {
                $html = $this->withPageData($html, $slug, $path === '/');
            }
        } catch (Throwable $e) {
            report($e);
            $html = $shell;
        }

        $res = response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => $abCookie ? 'no-store' : 'no-cache']);
        if ($abCookie) {
            $res->headers->setCookie($abCookie);
        }

        return $this->withClickCookie($res);
    }

    /**
     * The page's own data (the same JSON as the `get` call) written into the HTML, with its code files preloaded,
     * so the app draws the page at once instead of waiting for a request and showing a spinner. Live pages only;
     * a draft or a very large page falls back to the normal request.
     */
    private function withPageData(string $html, string $slug, bool $home): string
    {
        try {
            $data = app(LandingPages::class)->publicPayload($slug);
            if ($data === null) {
                return $html;
            }
            if ($home) {
                $data['home'] = true;
            }
            $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_PRESERVE_ZERO_FRACTION);
            if (! is_string($json) || strlen($json) > 400_000) {
                return $html;
            }
            $html = $this->withSeo($html, $slug, $data);
            $head = '';
            foreach ($this->pageChunks('LandingPage') as $chunk) {
                $head .= '<link rel="modulepreload" crossorigin href="/'.htmlspecialchars($chunk, ENT_QUOTES).'">';
            }
            $head .= '<script id="__LP_BOOTSTRAP__" type="application/json">'.$json.'</script>';
            $pos = stripos($html, '</head>');

            return $pos === false ? $html : substr($html, 0, $pos).$head.substr($html, $pos);
        } catch (Throwable $e) {
            report($e);

            return $html;
        }
    }

    /**
     * Title, description, canonical and link-preview tags for this page, in the HTML itself: crawlers and the
     * Facebook / WhatsApp link preview do not run the app, so without this they would read the home page's tags.
     */
    private function withSeo(string $html, string $slug, array $data): string
    {
        $page = $data['page'] ?? [];
        $e = fn (string $v) => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $origin = rtrim((string) config('app.url'), '/');
        // The page shown on "/" keeps the bare domain as its own address.
        $url = empty($data['home']) ? $origin.'/lp/'.rawurlencode($slug) : $origin.'/';
        $title = trim((string) ($page['seo_title'] ?: ($page['title'] ?? '')));
        $desc = mb_substr(trim(preg_replace('/\s+/', ' ', (string) ($page['seo_description'] ?? ''))), 0, 300);
        $img = (string) (($page['og_image'] ?? '') ?: ($data['settings']['defaultOg'] ?? ''));
        $set = function (string $h, string $pattern, string $tag) {
            $out = preg_replace($pattern, $tag, $h, 1, $n);

            return $n ? $out : (($pos = stripos($h, '</head>')) === false ? $h : substr($h, 0, $pos).$tag.substr($h, $pos));
        };
        if ($title !== '') {
            $html = preg_replace('#<title>.*?</title>#s', '<title>'.$e($title).'</title>', $html, 1);
            $html = $set($html, '#<meta property="og:title" content="[^"]*"\s*/?>#', '<meta property="og:title" content="'.$e($title).'" />');
            $html = $set($html, '#<meta name="twitter:title" content="[^"]*"\s*/?>#', '<meta name="twitter:title" content="'.$e($title).'" />');
        }
        if ($desc !== '') {
            $html = $set($html, '#<meta name="description" content="[^"]*"\s*/?>#', '<meta name="description" content="'.$e($desc).'">');
            $html = $set($html, '#<meta property="og:description" content="[^"]*"\s*/?>#', '<meta property="og:description" content="'.$e($desc).'" />');
            $html = $set($html, '#<meta name="twitter:description" content="[^"]*"\s*/?>#', '<meta name="twitter:description" content="'.$e($desc).'" />');
        }
        if ($img !== '') {
            $html = $set($html, '#<meta property="og:image" content="[^"]*"\s*/?>#', '<meta property="og:image" content="'.$e($img).'" />');
            $html = $set($html, '#<meta name="twitter:image" content="[^"]*"\s*/?>#', '<meta name="twitter:image" content="'.$e($img).'" />');
        }
        $html = $set($html, '#<meta property="og:url" content="[^"]*"\s*/?>#', '<meta property="og:url" content="'.$e($url).'" />');
        $html = $set($html, '#<meta property="og:type" content="[^"]*"\s*/?>#', '<meta property="og:type" content="website" />');

        return $set($html, '#<link rel="canonical" href="[^"]*"\s*/?>#', '<link rel="canonical" href="'.$e($url).'" />');
    }
}
