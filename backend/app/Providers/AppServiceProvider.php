<?php

namespace App\Providers;

use App\Models\User;
use App\Support\Auth\GoTrue;
use App\Support\Auth\Jwt;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Replacements for the Supabase database triggers (run by the data API, RPCs and functions).
        \App\Support\Rest\Hooks\OrderTriggers::register();

        // "Authorization: Bearer <access_token>" from supabase-js. Anything that is not a valid,
        // unexpired token of an active session (including the public key) is treated as anon.
        Auth::viaRequest('supabase-jwt', function (Request $request): ?User {
            $token = (string) $request->bearerToken();
            if ($token === '' || substr_count($token, '.') !== 2) {
                return null;
            }
            $claims = Jwt::decode($token, GoTrue::secret());
            if (! $claims || ($claims['role'] ?? null) !== 'authenticated' || empty($claims['sub'])) {
                return null;
            }
            if (! empty($claims['session_id']) && ! GoTrue::sessionActive($claims['session_id'])) {
                return null;
            }
            $user = User::find($claims['sub']);
            if (! $user || $user->isBanned()) {
                return null;
            }
            $request->attributes->set('auth_session_id', $claims['session_id'] ?? null);

            return $user;
        });
    }
}
