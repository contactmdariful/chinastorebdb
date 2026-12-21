<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Port of has_any_role(auth.uid()): signed-in user with at least one team role. */
class EnsureStaff
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user || ! $user->access()->isStaff()) {
            return response()->json(['message' => 'Not authorized'], 403);
        }

        return $next($request);
    }
}
