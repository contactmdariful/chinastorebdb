<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Old address → new address. Product slug changes add a row by themselves (source "auto"); staff can add more
 * (source "manual"). Only /product/… and /lp/… addresses are looked up, because those are the ones the server answers.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('redirects', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('from_path', 255)->unique();
            $table->string('to_path', 500);
            $table->string('source', 10)->default('manual'); // auto | manual
            $table->unsignedInteger('hits')->default(0);
            $table->dateTime('last_hit_at', 6)->nullable();
            $table->foreignUuid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('redirects');
    }
};
