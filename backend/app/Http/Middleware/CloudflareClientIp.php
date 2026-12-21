<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Response;

/**
 * Behind the Cloudflare proxy every request arrives from a Cloudflare address. With
 * TRUST_CLOUDFLARE=true the visitor's own IP (CF-Connecting-IP) becomes the request IP everywhere:
 * rate limits, order IP rules, fraud checks, country and Meta matching.
 *
 * The header is only believed when the request really comes from Cloudflare: anyone can send a
 * CF-Connecting-IP header straight to the server, and the setting can then stay on safely while the
 * proxy is still off (requests that skip Cloudflare keep their own address).
 */
class CloudflareClientIp
{
    /** https://www.cloudflare.com/ips/ */
    public const RANGES = [
        '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
        '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
        '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
        '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
        '2a06:98c0::/29', '2c0f:f248::/32',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (config('services.trust_cloudflare')) {
            $from = (string) $request->server->get('REMOTE_ADDR', '');
            $ip = trim((string) $request->header('cf-connecting-ip'));
            if ($from !== '' && IpUtils::checkIp($from, self::RANGES)
                && $ip !== '' && filter_var($ip, FILTER_VALIDATE_IP)) {
                $request->server->set('REMOTE_ADDR', $ip);
            }
        }

        return $next($request);
    }
}
