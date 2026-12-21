<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * One ported Supabase Edge Function, served at /functions/v1/{name}[/{subpath}].
 * Same request/response JSON as the Deno original; see each class for its source.
 */
abstract class EdgeFunction
{
    /** Same headers as `npm:@supabase/supabase-js/cors`. */
    public const CORS = [
        'Access-Control-Allow-Origin' => '*',
        'Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
        'Access-Control-Allow-Methods' => 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    ];

    abstract public function handle(Request $request, string $subpath): Response;

    /** Extra CORS headers for this function (e.g. a longer preflight cache). */
    public function cors(): array
    {
        return self::CORS;
    }

    protected function json(mixed $body, int $status = 200): Response
    {
        return response(json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $status,
            $this->cors() + ['Content-Type' => 'application/json']);
    }

    /** Roles the Edge Functions accepted as "admin or staff". */
    public const STAFF_ROLES = ['admin', 'super_admin', 'manager', 'staff'];

    /**
     * verifyAdminOrServiceRole(): a signed-in user with one of STAFF_ROLES, else the same 401 answers.
     * (The service-role key has no equivalent here: server code calls the PHP classes directly.)
     */
    protected function denyUnlessStaff(Request $request): ?Response
    {
        if (! str_starts_with((string) $request->header('Authorization'), 'Bearer ')) {
            return $this->json(['error' => 'Missing Authorization header'], 401);
        }
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Invalid token'], 401);
        }
        if (array_intersect($user->access()->roles, self::STAFF_ROLES) === []) {
            return $this->json(['error' => 'Admin access required'], 401);
        }

        return null;
    }

    /**
     * The visitor's IP. Behind Cloudflare, CloudflareClientIp has already made CF-Connecting-IP the request IP —
     * but only for requests that really come from a Cloudflare address. The header itself is never read here:
     * the server's own address is public, and a request sent straight to it could put any IP in that header
     * (to get round order IP blocks, order limits and fraud checks).
     */
    protected function clientIp(Request $request): ?string
    {
        return $request->ip();
    }
}
