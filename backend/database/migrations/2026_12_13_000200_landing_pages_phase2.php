<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Landing pages, second round: trash, scheduled publishing, custom CSS, page history, saved blocks,
 * daily visits, shared settings (incl. the AI key, stored encrypted), AI usage log, and the landing.* permissions.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $t) {
            $t->dateTime('deleted_at')->nullable()->index();
            $t->dateTime('publish_at')->nullable();
            $t->mediumText('custom_css')->nullable();
        });

        Schema::create('landing_page_revisions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('page_id')->index();
            $t->string('title', 200);
            $t->string('status', 12)->default('draft');
            $t->string('hash', 32);
            $t->mediumText('content')->nullable();
            $t->mediumText('custom_html')->nullable();
            $t->mediumText('custom_css')->nullable();
            $t->uuid('created_by')->nullable();
            $t->dateTime('created_at');
        });

        Schema::create('landing_blocks', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('name', 120);
            $t->mediumText('section');
            $t->uuid('created_by')->nullable();
            $t->dateTime('created_at');
        });

        Schema::create('landing_page_views', function (Blueprint $t) {
            $t->uuid('page_id');
            $t->date('day');
            $t->unsignedInteger('views')->default(0);
            $t->primary(['page_id', 'day']);
        });

        Schema::create('landing_settings', function (Blueprint $t) {
            $t->string('key', 40)->primary();
            $t->mediumText('value')->nullable();
            $t->dateTime('updated_at')->nullable();
        });

        Schema::create('landing_ai_runs', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('user_id')->nullable();
            $t->string('kind', 24);
            $t->string('model', 60)->nullable();
            $t->unsignedInteger('tokens_in')->default(0);
            $t->unsignedInteger('tokens_out')->default(0);
            $t->unsignedInteger('cost_micro')->default(0); // estimated cost in millionths of a US dollar
            $t->boolean('ok')->default(true);
            $t->dateTime('created_at')->index();
        });

        $this->grantPermissions();
    }

    private function grantPermissions(): void
    {
        if (! Schema::hasTable('permissions') || ! Schema::hasTable('role_permissions')) {
            return;
        }
        $defs = [
            'landing.view' => ['View landing pages', ['admin', 'manager', 'staff']],
            'landing.manage' => ['Create, edit, publish and delete landing pages; use the AI builder', ['admin', 'manager']],
        ];
        foreach ($defs as $key => [$label, $roles]) {
            if (! DB::table('permissions')->where('key', $key)->exists()) {
                DB::table('permissions')->insert(['id' => (string) Str::uuid(), 'key' => $key, 'description' => $label, 'label' => $label, 'group_name' => 'landing']);
            }
            foreach ($roles as $role) {
                if (! DB::table('role_permissions')->where('role', $role)->where('permission_key', $key)->exists()) {
                    DB::table('role_permissions')->insert(['id' => (string) Str::uuid(), 'role' => $role, 'permission_key' => $key]);
                }
            }
        }
    }

    public function down(): void
    {
        foreach (['landing_ai_runs', 'landing_settings', 'landing_page_views', 'landing_blocks', 'landing_page_revisions'] as $t) {
            Schema::dropIfExists($t);
        }
        Schema::table('landing_pages', function (Blueprint $t) {
            $t->dropColumn(['deleted_at', 'publish_at', 'custom_css']);
        });
        if (Schema::hasTable('permissions')) {
            DB::table('role_permissions')->whereIn('permission_key', ['landing.view', 'landing.manage'])->delete();
            DB::table('permissions')->whereIn('key', ['landing.view', 'landing.manage'])->delete();
        }
    }
};
