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
        try {
            $page = $slug !== null ? DB::table('landing_pages')->where('slug', $slug)->first() : null;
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

        return $this->withClickCookie(response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']));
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
}
