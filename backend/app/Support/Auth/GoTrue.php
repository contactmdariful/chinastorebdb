<?php

namespace App\Support\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Issues and rotates sessions exactly in the shape Supabase Auth (GoTrue) returns them,
 * so supabase-js stores, refreshes and decodes them unchanged.
 */
final class GoTrue
{
    public const ACCESS_TTL = 3600;          // seconds, like Supabase default

    public const REUSE_GRACE_SECONDS = 10;   // concurrent tabs refreshing at once

    public static function secret(): string
    {
        $secret = (string) config('services.gotrue.jwt_secret');
        if ($secret === '') {
            $secret = hash('sha256', 'gotrue|'.config('app.key'));
        }

        return $secret;
    }

    public static function newSession(User $user, ?string $userAgent, ?string $ip): array
    {
        $sessionId = (string) Str::uuid();
        DB::table('auth_sessions')->insert([
            'id' => $sessionId, 'user_id' => $user->id, 'user_agent' => $userAgent ? mb_substr($userAgent, 0, 500) : null, 'ip' => $ip,
        ]);

        return self::issue($user, $sessionId);
    }

    /** Rotates a refresh token. Null = invalid / revoked session. */
    public static function refresh(string $refreshToken): ?array
    {
        return DB::transaction(function () use ($refreshToken) {
            $row = DB::table('auth_refresh_tokens')->where('token_hash', hash('sha256', $refreshToken))->lockForUpdate()->first();
            if (! $row) {
                return null;
            }
            $session = DB::table('auth_sessions')->where('id', $row->session_id)->lockForUpdate()->first();
            if (! $session || $session->revoked_at !== null) {
                return null;
            }
            if ($row->revoked) {
                $grace = $row->revoked_at && now('UTC')->diffInSeconds($row->revoked_at, true) <= self::REUSE_GRACE_SECONDS;
                if (! $grace) {
                    // Stolen/replayed refresh token: end the whole session.
                    DB::table('auth_sessions')->where('id', $session->id)->update(['revoked_at' => now('UTC')]);
                    DB::table('auth_refresh_tokens')->where('session_id', $session->id)->update(['revoked' => true]);

                    return null;
                }
            } else {
                DB::table('auth_refresh_tokens')->where('id', $row->id)->update(['revoked' => true, 'revoked_at' => now('UTC')]);
            }
            $user = User::find($row->user_id);
            if (! $user || $user->isBanned()) {
                return null;
            }
            DB::table('auth_sessions')->where('id', $session->id)->update(['updated_at' => now('UTC')]);

            return self::issue($user, $session->id);
        });
    }

    public static function revokeSession(string $sessionId): void
    {
        DB::table('auth_sessions')->where('id', $sessionId)->update(['revoked_at' => now('UTC')]);
        DB::table('auth_refresh_tokens')->where('session_id', $sessionId)->update(['revoked' => true, 'revoked_at' => now('UTC')]);
    }

    public static function revokeOtherSessions(User $user, ?string $keepSessionId): void
    {
        $ids = DB::table('auth_sessions')->where('user_id', $user->id)->whereNull('revoked_at')
            ->when($keepSessionId, fn ($q) => $q->where('id', '!=', $keepSessionId))->pluck('id');
        foreach ($ids as $id) {
            self::revokeSession($id);
        }
    }

    public static function sessionActive(string $sessionId): bool
    {
        return DB::table('auth_sessions')->where('id', $sessionId)->whereNull('revoked_at')->exists();
    }

    private static function issue(User $user, string $sessionId): array
    {
        $now = time();
        $refresh = Str::random(40);
        DB::table('auth_refresh_tokens')->insert([
            'token_hash' => hash('sha256', $refresh), 'session_id' => $sessionId, 'user_id' => $user->id,
        ]);
        $userJson = self::userJson($user);
        $access = Jwt::encode([
            'iss' => rtrim((string) config('app.url'), '/').'/auth/v1',
            'sub' => $user->id,
            'aud' => 'authenticated',
            'exp' => $now + self::ACCESS_TTL,
            'iat' => $now,
            'email' => $user->email ?? '',
            'phone' => $user->phone ?? '',
            'app_metadata' => $userJson['app_metadata'],
            'user_metadata' => $userJson['user_metadata'],
            'role' => 'authenticated',
            'aal' => 'aal1',
            'amr' => [['method' => 'password', 'timestamp' => $now]],
            'session_id' => $sessionId,
            'is_anonymous' => false,
        ], self::secret());

        return [
            'access_token' => $access,
            'token_type' => 'bearer',
            'expires_in' => self::ACCESS_TTL,
            'expires_at' => $now + self::ACCESS_TTL,
            'refresh_token' => $refresh,
            'user' => $userJson,
        ];
    }

    /** GoTrue user object. */
    public static function userJson(User $user): array
    {
        $iso = fn ($d) => $d ? $d->copy()->utc()->format('Y-m-d\TH:i:s.u\Z') : null;

        return [
            'id' => $user->id,
            'aud' => 'authenticated',
            'role' => 'authenticated',
            'email' => $user->email ?? '',
            'email_confirmed_at' => $iso($user->email_verified_at),
            'phone' => $user->phone ?? '',
            'confirmed_at' => $iso($user->email_verified_at ?? $user->phone_verified_at),
            'last_sign_in_at' => $iso($user->last_sign_in_at),
            'app_metadata' => (object) ($user->app_metadata ?: ['provider' => 'email', 'providers' => ['email']]),
            'user_metadata' => (object) ($user->user_metadata ?? []),
            'identities' => [],
            'created_at' => $iso($user->created_at),
            'updated_at' => $iso($user->updated_at),
            'is_anonymous' => false,
        ];
    }
}
