<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Minimal data for the frontend end-to-end check (CI only): one admin, one product, one category. */
class E2eSeeder extends Seeder
{
    public function run(): void
    {
        $uid = (string) Str::uuid();
        DB::table('users')->insert(['id' => $uid, 'email' => env('E2E_ADMIN_EMAIL'), 'password' => bcrypt(env('E2E_ADMIN_PASSWORD'))]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        DB::table('products')->insert(['id' => (string) Str::uuid(), 'name_en' => 'E2E Seed', 'slug' => 'e2e-seed', 'price' => 300, 'cost_price' => 120]);
        DB::table('categories')->insert(['id' => (string) Str::uuid(), 'name_en' => 'E2E Category', 'slug' => 'e2e-cat']);
    }
}
