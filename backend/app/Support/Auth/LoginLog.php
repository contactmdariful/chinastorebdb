<?php

namespace App\Support\Auth;

use App\Models\User;
use App\Support\WhatsApp\WhatsApp;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** A log of sign-in attempts, and the alert to the admin numbers when someone keeps failing on a real account. */
final class LoginLog
{
    public const MAX_FAILS = 5;

    public const LOCK_SECONDS = 900;

    public static function record(string $email, ?string $userId, Request $request, string $outcome): void
    {
        try {
            DB::table('login_events')->insert(['id' => (string) Str::uuid(), 'email' => mb_substr($email, 0, 190), 'user_id' => $userId, 'ip' => $request->ip(),
                'user_agent' => $request->userAgent() ? mb_substr($request->userAgent(), 0, 255) : null, 'outcome' => $outcome,
                'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /** Tells the admin numbers (once per account and hour) that a real account was locked after repeated failures. */
    public static function alertLocked(User $user, ?string $ip): void
    {
        try {
            foreach (WhatsApp::adminPhones() as $phone) {
                WhatsApp::queue('security', 'login-lock:'.$user->id.':'.now('UTC')->format('YmdH').':'.$phone, $phone,
                    "Security alert: ".self::MAX_FAILS." failed sign-in attempts for {$user->email} from {$ip}. This sign-in is locked for ".(self::LOCK_SECONDS / 60).' minutes. If this was not your team, change the password and turn on two-step login.');
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    public static function prune(int $days = 90): int
    {
        return DB::table('login_events')->where('created_at', '<', now('UTC')->subDays($days)->format('Y-m-d H:i:s'))->delete();
    }
}
