<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** "Download customer data" permission: Admin and Manager have it, plain staff do not (it can be given per person in Team). */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('permissions') || ! Schema::hasTable('role_permissions')) {
            return;
        }
        $key = 'data.export';
        $label = 'Download customer data (CSV / PDF with names and phone numbers)';
        if (! DB::table('permissions')->where('key', $key)->exists()) {
            DB::table('permissions')->insert(['id' => (string) Str::uuid(), 'key' => $key, 'description' => $label, 'label' => $label, 'group_name' => 'security']);
        }
        foreach (['admin', 'manager'] as $role) {
            if (! DB::table('role_permissions')->where('role', $role)->where('permission_key', $key)->exists()) {
                DB::table('role_permissions')->insert(['id' => (string) Str::uuid(), 'role' => $role, 'permission_key' => $key]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('role_permissions')) {
            DB::table('role_permissions')->where('permission_key', 'data.export')->delete();
        }
        if (Schema::hasTable('permissions')) {
            DB::table('permissions')->where('key', 'data.export')->delete();
        }
    }
};
