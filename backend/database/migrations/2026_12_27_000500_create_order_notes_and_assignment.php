<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Order team: a note log per order (who wrote what, when; pinned notes stay on top), who an order is assigned to,
 * and when staff first touched a new order (the 15 / 30 minute call timer starts at created_at and stops there).
 * The old single admin_notes text becomes the first note of its order.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('order_notes')) {
            Schema::create('order_notes', function (Blueprint $table) {
                $table->string('id', 36)->primary();
                $table->string('order_id', 36);
                $table->string('user_id', 36)->nullable();
                $table->string('user_name', 120);
                $table->string('kind', 16)->default('internal'); // call | customer | internal | system
                $table->text('body');
                $table->boolean('pinned')->default(false);
                $table->dateTime('created_at', 6)->useCurrent();
                $table->index(['order_id', 'created_at']);
                $table->index('pinned');
            });
        }

        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'assigned_to')) {
                $table->string('assigned_to', 36)->nullable()->index();
            }
            if (! Schema::hasColumn('orders', 'assigned_name')) {
                $table->string('assigned_name', 120)->nullable();
            }
            if (! Schema::hasColumn('orders', 'assigned_at')) {
                $table->dateTime('assigned_at')->nullable();
            }
            if (! Schema::hasColumn('orders', 'first_contact_at')) {
                $table->dateTime('first_contact_at')->nullable();
            }
        });

        // Orders that already had a call or a note count as touched, so the timer only looks at genuinely untouched ones.
        DB::table('orders')->whereNull('first_contact_at')
            ->where(fn ($q) => $q->whereNotNull('call_status')->orWhere(fn ($w) => $w->whereNotNull('admin_notes')->where('admin_notes', '!=', '')))
            ->update(['first_contact_at' => DB::raw('COALESCE(updated_at, created_at)')]);

        DB::table('orders')->whereNotNull('admin_notes')->where('admin_notes', '!=', '')->orderBy('created_at')->select(['id', 'admin_notes', 'created_at', 'updated_at'])
            ->chunk(500, function ($rows) {
                $batch = [];
                foreach ($rows as $o) {
                    $batch[] = ['id' => (string) Str::uuid(), 'order_id' => $o->id, 'user_id' => null, 'user_name' => 'Earlier note', 'kind' => 'internal',
                        'body' => (string) $o->admin_notes, 'pinned' => false, 'created_at' => $o->updated_at ?: $o->created_at];
                }
                DB::table('order_notes')->insert($batch);
            });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            foreach (['assigned_to', 'assigned_name', 'assigned_at', 'first_contact_at'] as $c) {
                if (Schema::hasColumn('orders', $c)) {
                    $table->dropColumn($c);
                }
            }
        });
        Schema::dropIfExists('order_notes');
    }
};
