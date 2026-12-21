<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Owner's decision (10 Dec 2026): this Grameenphone mobile IPv4 is shared by many customers (CGNAT), so its block
// is removed. (IP blocks no longer stop orders anyway; they only mark them as suspicious.)
return new class extends Migration
{
    public function up(): void
    {
        DB::table('blocked_entries')->where('type', 'ip')->where('value', '37.111.206.244')->delete();
    }

    public function down(): void
    {
        // not restored
    }
};
