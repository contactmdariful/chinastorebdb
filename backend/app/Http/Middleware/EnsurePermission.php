<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** route middleware "permission:orders.edit" — super_admin always passes. */
class EnsurePermission
{
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $access = $request->user()?->access();
        if (! $access || ! collect($permissions)->contains(fn ($p) => $access->can($p))) {
            return response()->json(['message' => 'Not authorized'], 403);
        }

        return $next($request);
    }
}
