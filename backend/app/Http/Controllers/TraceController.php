<?php

namespace App\Http\Controllers;

use App\Support\Geo\GeoCountry;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * /cdn-cgi/trace in Cloudflare's format. The storefront reads h= and loc= from it to decide the
 * visitor's region (consent rules, Meta Pixel). Behind Cloudflare's proxy Cloudflare answers this
 * address itself; served directly, this answers with the same fields.
 */
class TraceController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $ip = (string) $request->ip();
        $cc = GeoCountry::of($ip) ?? 'XX';
        $lines = [
            'fl=self', 'h='.$request->getHost(), 'ip='.$ip, 'ts='.sprintf('%.3f', microtime(true)),
            'visit_scheme='.$request->getScheme(), 'uag='.substr((string) $request->userAgent(), 0, 300),
            'colo=SELF', 'sliver=none', 'http=http/1.1', 'loc='.$cc, 'tls=TLSv1.3', 'sni=plaintext', 'warp=off', 'gateway=off', 'rbi=off', 'kex=X25519',
        ];

        return response(implode("\n", $lines)."\n", 200, ['Content-Type' => 'text/plain', 'Cache-Control' => 'no-store']);
    }
}
