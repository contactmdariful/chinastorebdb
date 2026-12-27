<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Auth\GoTrue;
use App\Support\Auth\LoginLog;
use App\Support\Auth\PasswordCheck;
use App\Support\Auth\TwoFactor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Supabase Auth (GoTrue) endpoints used by supabase-js: signInWithPassword, refreshSession, getUser,
 * updateUser, signOut. Response and error shapes follow GoTrue so the frontend behaves the same.
 */
class GoTrueController extends Controller
{
    private function error(int $status, string $code, string $msg): JsonResponse
    {
        return response()->json(['code' => $status, 'error_code' => $code, 'msg' => $msg], $status);
    }

    public function token(Request $request): JsonResponse
    {
        return match ($request->query('grant_type')) {
            'password' => $this->password($request),
            'refresh_token' => $this->refresh($request),
            default => $this->error(400, 'validation_failed', 'Unsupported grant type'),
        };
    }

    private function password(Request $request): JsonResponse
    {
        return $this->signIn($request, null);
    }

    /** Sign-in for staff with two-step login: email, password and the code from the authenticator app (or a recovery code). */
    public function mfaLogin(Request $request): JsonResponse
    {
        $code = trim((string) $request->input('code'));

        return $code === '' ? $this->error(400, 'validation_failed', 'missing code') : $this->signIn($request, $code);
    }

    private function signIn(Request $request, ?string $code): JsonResponse
    {
        $email = mb_strtolower(trim((string) $request->input('email')));
        $password = (string) $request->input('password');
        if ($email === '' || $password === '') {
            return $this->error(400, 'validation_failed', 'missing email or phone');
        }
        $throttle = 'login:'.$email.'|'.$request->ip();
        if (RateLimiter::tooManyAttempts($throttle, 8)) {
            return $this->error(429, 'over_request_rate_limit', 'Request rate limit reached');
        }
        // Repeated failures lock this sign-in (this email from this address) for 15 minutes; the real owner on another address is not affected.
        $fails = 'loginfail:'.$email.'|'.$request->ip();
        if (RateLimiter::tooManyAttempts($fails, LoginLog::MAX_FAILS)) {
            LoginLog::record($email, null, $request, 'locked');

            return $this->error(429, 'over_request_rate_limit', 'Too many failed attempts. Try again in 15 minutes.');
        }
        $user = User::whereRaw('lower(email) = ?', [$email])->first();
        $fail = function (string $outcome, string $msg) use ($request, $email, $user, $throttle, $fails): JsonResponse {
            RateLimiter::hit($throttle, 60);
            RateLimiter::hit($fails, LoginLog::LOCK_SECONDS);
            LoginLog::record($email, $user?->id, $request, $outcome);
            if ($user && RateLimiter::attempts($fails) === LoginLog::MAX_FAILS && $user->access()->isStaff()) {
                LoginLog::alertLocked($user, $request->ip());
            }

            return $this->error(400, 'invalid_credentials', $msg);
        };
        if (! $user || $user->isBanned() || ! PasswordCheck::verify($user, $password)) {
            return $fail('bad_password', 'Invalid login credentials');
        }
        if (TwoFactor::enabled($user)) {
            if ($code === null) {
                LoginLog::record($email, $user->id, $request, 'needs_code');

                return $this->error(400, 'mfa_required', 'Two-step code required');
            }
            if (! TwoFactor::check($user, $code)) {
                return $fail('bad_code', 'That code is not right');
            }
        }
        RateLimiter::clear($throttle);
        RateLimiter::clear($fails);
        $user->forceFill(['last_sign_in_at' => now('UTC')])->saveQuietly();
        LoginLog::record($email, $user->id, $request, 'success');

        return response()->json(GoTrue::newSession($user->fresh(), $request->userAgent(), $request->ip()));
    }

    private function refresh(Request $request): JsonResponse
    {
        $token = (string) $request->input('refresh_token');
        $session = $token === '' ? null : GoTrue::refresh($token);

        return $session
            ? response()->json($session)
            : $this->error(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    }

    public function user(Request $request): JsonResponse
    {
        $user = $request->user();

        return $user ? response()->json(GoTrue::userJson($user))
            : $this->error(403, 'bad_jwt', 'invalid JWT: unable to parse or verify signature');
    }

    public function updateUser(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user) {
            return $this->error(403, 'bad_jwt', 'invalid JWT: unable to parse or verify signature');
        }
        if ($request->has('password')) {
            $password = (string) $request->input('password');
            if (mb_strlen($password) < 6) {
                return $this->error(422, 'weak_password', 'Password should be at least 6 characters.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();
            GoTrue::revokeOtherSessions($user, $request->attributes->get('auth_session_id'));
        }
        if (is_array($request->input('data'))) {
            $user->forceFill(['user_metadata' => array_merge($user->user_metadata ?? [], $request->input('data'))])->save();
        }

        return response()->json(GoTrue::userJson($user->fresh()));
    }

    public function logout(Request $request): \Illuminate\Http\Response|JsonResponse
    {
        $user = $request->user();
        $sessionId = $request->attributes->get('auth_session_id');
        if ($user && $request->query('scope') === 'global') {
            GoTrue::revokeOtherSessions($user, null);
        } elseif ($user && $request->query('scope') === 'others') {
            GoTrue::revokeOtherSessions($user, $sessionId);
        } elseif ($sessionId) {
            GoTrue::revokeSession($sessionId);
        }

        return response()->noContent();
    }
}
