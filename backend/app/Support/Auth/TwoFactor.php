<?php

namespace App\Support\Auth;

use App\Models\User;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/** Optional 2-step login for staff: an authenticator app code, or one of eight single-use recovery codes. */
final class TwoFactor
{
    public static function enabled(User|string $user): bool
    {
        return DB::table('user_totp')->where('user_id', $user instanceof User ? $user->id : $user)->whereNotNull('confirmed_at')->exists();
    }

    public static function status(User $user): array
    {
        $row = DB::table('user_totp')->where('user_id', $user->id)->first();
        $left = $row && $row->confirmed_at ? count(json_decode((string) $row->recovery_hashes, true) ?: []) : 0;

        return ['enabled' => (bool) ($row && $row->confirmed_at), 'recovery_codes_left' => $left];
    }

    /** Starts (or restarts) set-up: a new secret that does nothing until a code from the app confirms it. */
    public static function begin(User $user, string $issuer): array
    {
        if (self::enabled($user)) {
            throw new \InvalidArgumentException('Two-step login is already on');
        }
        $secret = Totp::newSecret();
        DB::table('user_totp')->updateOrInsert(['user_id' => $user->id], ['secret_enc' => Crypt::encryptString($secret), 'confirmed_at' => null,
            'recovery_hashes' => null, 'last_step' => null, 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')]);

        return ['secret' => $secret, 'uri' => Totp::uri((string) $user->email, $secret, $issuer)];
    }

    /** Confirms set-up with a code and returns the recovery codes (shown once). */
    public static function confirm(User $user, string $code): array
    {
        $row = DB::table('user_totp')->where('user_id', $user->id)->whereNull('confirmed_at')->first();
        if (! $row) {
            throw new \InvalidArgumentException('Start set-up first');
        }
        $step = Totp::verify(Crypt::decryptString($row->secret_enc), $code);
        if ($step === null) {
            throw new \InvalidArgumentException('That code is not right. Check your phone clock and try the newest code.');
        }
        $plain = [];
        for ($i = 0; $i < 8; $i++) {
            $plain[] = strtolower(Str::random(4)).'-'.strtolower(Str::random(4));
        }
        DB::table('user_totp')->where('user_id', $user->id)->update(['confirmed_at' => now('UTC')->format('Y-m-d H:i:s.u'), 'last_step' => $step,
            'recovery_hashes' => json_encode(array_map(fn ($c) => Hash::make($c), $plain))]);

        return $plain;
    }

    /** Checks the second step at sign-in: an app code (each only once) or a recovery code (used up). */
    public static function check(User $user, string $input): bool
    {
        $row = DB::table('user_totp')->where('user_id', $user->id)->whereNotNull('confirmed_at')->first();
        if (! $row) {
            return true;
        }
        $input = trim($input);
        if (preg_match('/^\d{3}\s?\d{3}$/', $input)) {
            $step = Totp::verify(Crypt::decryptString($row->secret_enc), $input, $row->last_step === null ? null : (int) $row->last_step);
            if ($step === null) {
                return false;
            }
            // Compare-and-set: two parallel requests with the same code cannot both pass.
            return DB::table('user_totp')->where('user_id', $user->id)->where(fn ($q) => $q->whereNull('last_step')->orWhere('last_step', '<', $step))
                ->update(['last_step' => $step]) === 1;
        }
        $code = strtolower($input);

        return DB::transaction(function () use ($user, $code) {
            $locked = DB::table('user_totp')->where('user_id', $user->id)->lockForUpdate()->first();
            $hashes = json_decode((string) ($locked->recovery_hashes ?? '[]'), true) ?: [];
            foreach ($hashes as $i => $h) {
                if (Hash::check($code, $h)) {
                    unset($hashes[$i]);
                    DB::table('user_totp')->where('user_id', $user->id)->update(['recovery_hashes' => json_encode(array_values($hashes))]);

                    return true;
                }
            }

            return false;
        });
    }

    public static function disable(User|string $user): void
    {
        DB::table('user_totp')->where('user_id', $user instanceof User ? $user->id : $user)->delete();
    }
}
