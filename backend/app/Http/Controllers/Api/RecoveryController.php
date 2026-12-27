<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Auth\GoTrue;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * GoTrue password recovery, as supabase.auth.resetPasswordForEmail() uses it (admin "Forgot password"):
 *  POST /auth/v1/recover?redirect_to=…  {email}  → e-mails a one-hour, single-use link
 *  GET  /auth/v1/verify?token=…&type=recovery&redirect_to=…
 *       → redirect_to#access_token=…&refresh_token=…&type=recovery (supabase-js signs in and fires
 *         PASSWORD_RECOVERY; the page then calls updateUser({password})).
 * The answer never says whether the e-mail exists. One e-mail per address per minute.
 */
class RecoveryController extends Controller
{
    private const TTL_MINUTES = 60;

    public function recover(Request $request): Response
    {
        $email = strtolower(trim((string) $request->input('email', '')));
        if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return response()->json(['code' => 400, 'error_code' => 'validation_failed', 'msg' => 'Unable to validate email address: invalid format'], 400);
        }
        $last = DB::table('password_reset_tokens')->where('email', $email)->value('created_at');
        if ($last && now('UTC')->diffInSeconds(\Illuminate\Support\Carbon::parse($last, 'UTC'), true) < 60) {
            return response()->json(['code' => 429, 'error_code' => 'over_email_send_rate_limit',
                'msg' => 'For security purposes, you can only request this after 60 seconds.'], 429);
        }
        $user = User::whereRaw('lower(email) = ?', [$email])->first();
        if ($user && ! $user->isBanned()) {
            $token = Str::random(48);
            DB::table('password_reset_tokens')->upsert([['email' => $email, 'token' => hash('sha256', $token), 'created_at' => now('UTC')]], ['email'], ['token', 'created_at']);
            $link = rtrim((string) config('app.url'), '/').'/auth/v1/verify?'.http_build_query(['token' => $token, 'type' => 'recovery',
                'redirect_to' => self::safeRedirect($request->query('redirect_to'))]);
            $text = "ChinaStoreBD — reset your password\n\nOpen this link to choose a new password (valid for one hour, works once):\n\n$link\n\n"
                ."If you did not ask for this, ignore this e-mail; your password stays the same.\n\n"
                ."পাসওয়ার্ড রিসেট করতে উপরের লিংকটি খুলুন (১ ঘণ্টা কার্যকর)। আপনি অনুরোধ না করে থাকলে এই ইমেইলটি উপেক্ষা করুন।";
            try {
                // The shop's own SMTP account when e-mail is switched on in Settings, else the server's default mailer.
                if (\App\Support\Mail\SiteMail::ready()) {
                    if (($err = \App\Support\Mail\SiteMail::sendNow($user->email, 'Reset your ChinaStoreBD password', $text)) !== null) {
                        throw new \RuntimeException($err);
                    }
                } else {
                    Mail::raw($text, fn ($m) => $m->to($user->email)->subject('Reset your ChinaStoreBD password'));
                }
            } catch (\Throwable $e) {
                Log::error('AUTH_RECOVER_MAIL', ['error' => $e->getMessage()]);

                return response()->json(['code' => 500, 'error_code' => 'unexpected_failure', 'msg' => 'Error sending recovery email'], 500);
            }
        }

        return response()->json(new \stdClass);
    }

    public function verify(Request $request): Response
    {
        $redirect = self::safeRedirect($request->query('redirect_to'));
        $token = (string) $request->query('token', '');
        $row = $request->query('type') === 'recovery' && $token !== ''
            ? DB::table('password_reset_tokens')->where('token', hash('sha256', $token))->first() : null;
        $fresh = $row && \Illuminate\Support\Carbon::parse($row->created_at, 'UTC')->addMinutes(self::TTL_MINUTES)->isFuture();
        $user = $fresh ? User::whereRaw('lower(email) = ?', [strtolower($row->email)])->first() : null;
        if ($row) {
            DB::table('password_reset_tokens')->where('email', $row->email)->delete(); // single use
        }
        if (! $user || $user->isBanned()) {
            return redirect()->away($redirect.'#'.http_build_query(['error' => 'access_denied', 'error_code' => 'otp_expired',
                'error_description' => 'Email link is invalid or has expired']), 303);
        }
        $user->forceFill(['last_sign_in_at' => now()])->save();
        $s = GoTrue::newSession($user, $request->userAgent(), $request->ip());

        return redirect()->away($redirect.'#'.http_build_query(['access_token' => $s['access_token'], 'expires_at' => $s['expires_at'],
            'expires_in' => $s['expires_in'], 'refresh_token' => $s['refresh_token'], 'token_type' => 'bearer', 'type' => 'recovery']), 303);
    }

    /** Only back to this site (the domain in APP_URL, or chinastorebdb.com); anything else goes to the site root. */
    public static function safeRedirect(mixed $url): string
    {
        $site = rtrim((string) config('app.url'), '/');
        $allowed = array_filter([parse_url($site, PHP_URL_HOST), 'chinastorebdb.com', 'www.chinastorebdb.com']);
        if (is_string($url) && ($u = parse_url($url)) && isset($u['scheme'], $u['host'])
            && in_array(strtolower($u['scheme']), ['https', 'http'], true) && in_array(strtolower($u['host']), $allowed, true)
            && ! isset($u['user']) && ! isset($u['pass'])) {
            return strtok($url, '#');
        }

        return $site.'/';
    }
}
