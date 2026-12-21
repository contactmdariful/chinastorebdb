<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Storefront content and settings: banners, menus, footer, homepage, pages, site/theme settings,
 * payment methods, newsletter and the storefront revision counter.
 * JSON columns hold the same documents as Supabase jsonb.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('banners', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title_en')->nullable();
            $table->text('subtitle_en')->nullable();
            $table->text('image_url');
            $table->text('link_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['is_active', 'sort_order']);
        });

        Schema::create('menus', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('location', 100);
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('menu_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('menu_id')->index()->constrained('menus')->cascadeOnDelete();
            $table->text('title_en');
            $table->string('url', 2048)->default('#');
            $table->uuid('parent_id')->nullable()->index();
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->foreign('parent_id')->references('id')->on('menu_items')->nullOnDelete();
        });

        Schema::create('footer_links', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('group_name_en');
            $table->text('title_en');
            $table->string('url', 2048)->default('#');
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['group_name_en', 'sort_order']);
        });

        Schema::create('footer_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->boolean('show_social_links')->default(true);
            $table->boolean('show_payment_icons')->default(true);
            $table->boolean('show_newsletter')->default(true);
            $table->text('facebook_url')->nullable();
            $table->text('instagram_url')->nullable();
            $table->text('youtube_url')->nullable();
            $table->text('tiktok_url')->nullable();
            $table->text('whatsapp_number')->nullable();
            $table->text('copyright_text')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('contact_phone')->nullable();
            $table->text('contact_email')->nullable();
            $table->text('contact_address')->nullable();
            $table->text('copyright_text_en')->nullable();
            $table->text('about_text_en')->nullable();
            $table->text('payment_methods')->nullable();
            $table->text('whatsapp_message')->nullable();
        });

        Schema::create('homepage_sections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('section_key')->unique();
            $table->text('title_en');
            $table->boolean('is_visible')->default(true);
            $table->integer('sort_order')->default(0);
            $table->json('config');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('subtitle_en')->nullable();
            $table->json('settings');
            $table->index(['is_visible', 'sort_order']);
        });

        Schema::create('static_pages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title_en');
            $table->string('slug')->unique();
            $table->longText('content_en')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('meta_title_en')->nullable();
            $table->text('meta_description_en')->nullable();
            $table->boolean('is_published')->default(true);
        });

        Schema::create('site_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('key')->unique();
            $table->json('value');
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('theme_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->json('config');
            $table->boolean('is_active')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        // Single row (id = 1). Bumped whenever public storefront data changes, so browsers refetch.
        Schema::create('storefront_revision', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary()->default(1);
            $table->unsignedBigInteger('rev')->default(1);
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('newsletter_subscribers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('subscribed_at', 6)->useCurrent();
        });

        Schema::create('payment_methods', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('slug')->unique();
            $table->text('logo_url')->nullable();
            $table->text('payment_number')->nullable();
            $table->string('account_type', 100)->nullable()->default('Personal');
            $table->text('instructions_bn')->nullable();
            $table->boolean('is_enabled')->default(false);
            $table->integer('sort_order')->default(0);
            $table->boolean('require_transaction_id')->default(false);
            $table->boolean('require_sender_number')->default(false);
            $table->boolean('allow_screenshot')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['payment_methods', 'newsletter_subscribers', 'storefront_revision', 'theme_settings', 'site_settings',
            'static_pages', 'homepage_sections', 'footer_settings', 'footer_links', 'menu_items', 'menus', 'banners'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
