<?php

namespace App\Support\Auth;

use App\Models\User;
use Illuminate\Support\Facades\Hash;

/**
 * Supabase (GoTrue) stores bcrypt hashes with the "$2a$" prefix. PHP verifies them, but Laravel's
 * bcrypt hasher refuses non-"$2y$" hashes ("does not use the Bcrypt algorithm"), which would lock every
 * imported user out. Verify "$2a$" directly, then upgrade the stored hash to Laravel's format.
 */
final class PasswordCheck
{
    public static function verify(User $user, string $plain): bool
    {
        $hash = (string) $user->password;
        if ($hash === '') {
            return false;
        }

        if (str_starts_with($hash, '$2a$') || str_starts_with($hash, '$2b$')) {
            if (! password_verify($plain, $hash)) {
                return false;
            }
            $user->forceFill(['password' => Hash::make($plain)])->saveQuietly();

            return true;
        }

        if (! Hash::check($plain, $hash)) {
            return false;
        }
        if (Hash::needsRehash($hash)) {
            $user->forceFill(['password' => Hash::make($plain)])->saveQuietly();
        }

        return true;
    }
}
