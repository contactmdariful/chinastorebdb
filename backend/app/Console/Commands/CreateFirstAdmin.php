<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Makes the first super admin of a fresh install. The deploy hands the e-mail and password over in the server's
 * .env (BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD, from GitHub secrets) and removes them again afterwards.
 * Does nothing when a super admin already exists, so running it on every deploy is safe.
 */
class CreateFirstAdmin extends Command
{
    protected $signature = 'site:create-admin';

    protected $description = 'Create the first super admin from BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD (only when none exists)';

    public function handle(): int
    {
        $email = mb_strtolower(trim((string) env('BOOTSTRAP_ADMIN_EMAIL', '')));
        $password = (string) env('BOOTSTRAP_ADMIN_PASSWORD', '');
        if ($email === '' || $password === '') {
            $this->line('No bootstrap admin given; nothing to do.');

            return self::SUCCESS;
        }
        if (! filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 10) {
            $this->error('Bootstrap admin needs a valid e-mail and a password of at least 10 characters.');

            return self::FAILURE;
        }
        if (DB::table('user_roles')->where('role', 'super_admin')->exists()) {
            $this->line('A super admin already exists; nothing to do.');

            return self::SUCCESS;
        }

        DB::transaction(function () use ($email, $password) {
            $now = now('UTC');
            $id = (string) Str::uuid();
            DB::table('users')->insert([
                'id' => $id, 'name' => 'Admin', 'email' => $email, 'password' => Hash::make($password),
                'email_verified_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'super_admin', 'created_at' => $now]);
            DB::table('team_profiles')->insert([
                'id' => (string) Str::uuid(), 'user_id' => $id, 'full_name' => 'Admin', 'display_name' => 'Admin',
                'is_active' => true, 'created_at' => $now, 'updated_at' => $now,
            ]);
        });
        $this->info("Super admin created for {$email}.");

        return self::SUCCESS;
    }
}
