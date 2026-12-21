<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Courier sync, webhooks, SMS, Meta (Facebook) events, team/permissions and accounting.
 */
return new class extends Migration
{
    public function up(): void
    {
        // ---------- Courier ----------
        // accepted_event_key is set only for applied/ignored decisions, so (order_id, accepted_event_key)
        // is unique exactly like the Postgres partial index courier_status_events_accepted_key.
        Schema::create('courier_status_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('provider', 16);    // pathao | steadfast | redx
            $table->string('source', 16);      // webhook | polling
            $table->string('raw_status', 100);
            $table->string('outcome', 32);
            $table->string('target_status', 32)->nullable();
            $table->string('event_key');
            $table->string('result', 16);      // applied | ignored | stale
            $table->text('reason')->nullable();
            $table->string('previous_status', 32);
            $table->string('resulting_status', 32);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->string('accepted_event_key')->nullable()
                ->storedAs("IF(`result` IN ('applied','ignored'), `event_key`, NULL)");
            $table->unique(['order_id', 'accepted_event_key']);
            $table->index(['order_id', 'created_at']);
        });

        Schema::create('courier_sync_leases', function (Blueprint $table) {
            $table->foreignUuid('order_id')->primary()->constrained('orders')->cascadeOnDelete();
            $table->uuid('lease_token');
            $table->dateTime('lease_until', 6);
        });

        // dedupe_hash replaces the Postgres expression index (order, provider, consignment, md5(message), time).
        Schema::create('courier_tracking_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('provider', 16);
            $table->string('consignment_id', 100)->nullable();
            $table->text('message');
            $table->string('provider_time', 64)->nullable();
            $table->dateTime('received_at', 6)->useCurrent();
            $table->char('dedupe_hash', 32)
                ->storedAs("MD5(CONCAT_WS('|', `provider`, IFNULL(`consignment_id`, ''), `message`, IFNULL(`provider_time`, '')))");
            $table->unique(['order_id', 'dedupe_hash']);
            $table->index(['order_id', 'received_at']);
        });

        Schema::create('webhook_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('source', 32);
            $table->string('event', 64)->nullable();
            $table->json('payload')->nullable();
            $table->string('status', 32)->default('received');
            $table->dateTime('created_at', 6)->useCurrent()->index();
            $table->string('courier_code', 32)->nullable();
            $table->string('order_id', 64)->nullable();
            $table->string('order_number', 32)->nullable();
            $table->string('status_received', 100)->nullable();
            $table->string('status_mapped', 32)->nullable();
            $table->string('processing_result', 32)->default('pending');
            $table->text('error_message')->nullable();
            $table->json('request_headers')->nullable();
            $table->json('response_sent')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->string('consignment_id', 100)->nullable();
            $table->string('raw_status', 100)->nullable();
            $table->dateTime('processed_at', 6)->nullable();
        });

        // ---------- SMS ----------
        Schema::create('order_sms_jobs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('order_status', 32);
            $table->boolean('order_created')->default(false);
            $table->dateTime('due_at', 6);
            $table->string('state', 16)->default('pending');
            $table->integer('attempts')->default(0);
            $table->uuid('lease_token')->nullable();
            $table->dateTime('lease_until', 6)->nullable();
            $table->text('last_error')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['order_id', 'order_status']);
            $table->index(['state', 'due_at']);
        });

        // Supabase-only callback config, kept so the import is complete; Laravel runs SMS from its scheduler.
        Schema::create('order_sms_dispatch_config', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary()->default(1);
            $table->text('callback_url');
            $table->text('publishable_key');
        });

        Schema::create('sms_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('phone', 50);
            $table->text('message');
            $table->string('type', 64)->nullable();
            $table->string('status', 32)->default('sent');
            $table->json('response')->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->index();
            $table->string('order_id', 64)->nullable()->index();
            $table->string('order_number', 32)->nullable();
            $table->string('phone_number', 50)->nullable();
            $table->text('error_message')->nullable();
            $table->json('provider_response')->nullable();
            $table->string('sms_type', 64)->nullable();
            $table->dateTime('sent_at', 6)->nullable();
        });

        // ---------- Meta (Facebook) ----------
        Schema::create('fb_purchase_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->unique()->constrained('orders')->cascadeOnDelete();
            $table->string('event_id');
            $table->string('event_name', 64)->default('Purchase');
            $table->string('status', 32)->default('pending')->index();
            $table->json('payload')->nullable();
            $table->json('response')->nullable();
            $table->text('error_message')->nullable();
            $table->dateTime('sent_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->integer('retry_count')->default(0);
            $table->dateTime('last_retry_at', 6)->nullable();
        });

        Schema::create('meta_event_log', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->dateTime('created_at', 6)->useCurrent()->index();
            $table->string('event_name', 64);
            $table->string('event_id')->nullable();
            $table->foreignUuid('order_id')->nullable()->index()->constrained('orders')->nullOnDelete();
            $table->string('source', 16);   // browser | server | trigger | worker | admin
            $table->string('status_before', 32)->nullable();
            $table->string('status_after', 32)->nullable();
            $table->integer('http_status')->nullable();
            $table->json('meta_response')->nullable();
            $table->boolean('success')->nullable();
            $table->integer('retry_count')->default(0);
            $table->text('skip_reason')->nullable();
            $table->boolean('test_mode')->default(false);
            $table->index(['event_name', 'created_at']);
        });

        Schema::create('meta_outbox', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('event_name', 32);   // Purchase | OrderPlaced
            $table->string('event_id')->unique();
            $table->dateTime('event_time', 6);
            $table->string('state', 16)->default('pending');  // pending | sending | sent | failed | skipped
            $table->integer('attempts')->default(0);
            $table->dateTime('next_attempt_at', 6)->useCurrent();
            $table->uuid('lease_token')->nullable();
            $table->dateTime('lease_until', 6)->nullable();
            $table->text('last_error')->nullable();
            $table->integer('http_status')->nullable();
            $table->dateTime('sent_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['order_id', 'event_name']);
            $table->index(['state', 'next_attempt_at']);
        });

        // ---------- Team & permissions ----------
        Schema::create('permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('key')->unique();
            $table->text('description')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->text('label')->nullable();
            $table->string('group_name', 64)->default('general');
        });

        $roles = ['super_admin', 'admin', 'manager', 'staff', 'support', 'technical'];

        Schema::create('role_permissions', function (Blueprint $table) use ($roles) {
            $table->uuid('id')->primary();
            $table->enum('role', $roles);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->string('permission_key')->nullable();
            $table->index(['role', 'permission_key']);
        });

        Schema::create('user_roles', function (Blueprint $table) use ($roles) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->enum('role', $roles)->default('staff');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['user_id', 'role']);
        });

        Schema::create('user_permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->index()->constrained('users')->cascadeOnDelete();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->string('permission_key')->nullable();
            $table->string('override_type', 16)->default('grant');
            $table->string('permission')->nullable();
        });

        Schema::create('team_profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->text('full_name');
            $table->string('phone', 50)->nullable();
            $table->text('avatar_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('display_name')->nullable();
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->nullable()->index()->constrained('users');
            $table->text('action');
            $table->string('entity_type', 64)->nullable();
            $table->string('entity_id', 64)->nullable();
            $table->json('details')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->dateTime('created_at', 6)->useCurrent()->index();
        });

        // ---------- Accounting ----------
        Schema::create('expense_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name_en');
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->text('description')->nullable();
            $table->boolean('is_recurring')->default(false);
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('category_id')->nullable()->index()->constrained('expense_categories');
            $table->decimal('amount', 12, 2)->default(0);
            $table->text('description')->nullable();
            $table->date('expense_date')->index(); // app defaults to today (Asia/Dhaka)
            $table->foreignUuid('created_by')->nullable()->index()->constrained('users');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('reference')->nullable();
            $table->boolean('is_paid')->default(true);
            $table->string('payment_method', 32)->default('cash');
        });

        Schema::create('income_categories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name_en');
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->text('description')->nullable();
        });

        Schema::create('incomes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('category_id')->nullable()->index()->constrained('income_categories');
            $table->decimal('amount', 12, 2)->default(0);
            $table->text('description')->nullable();
            $table->date('income_date')->index();
            $table->foreignUuid('created_by')->nullable()->index()->constrained('users');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('reference')->nullable();
        });
    }

    public function down(): void
    {
        foreach (['incomes', 'income_categories', 'expenses', 'expense_categories', 'activity_logs', 'team_profiles',
            'user_permissions', 'user_roles', 'role_permissions', 'permissions', 'meta_outbox', 'meta_event_log',
            'fb_purchase_events', 'sms_logs', 'order_sms_dispatch_config', 'order_sms_jobs', 'webhook_logs',
            'courier_tracking_messages', 'courier_sync_leases', 'courier_status_events'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
