<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Landing pages: one page per product (or free-standing), built from blocks or pasted HTML, edited in the admin. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('landing_pages', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('slug', 120)->unique();
            $t->string('title', 200);
            $t->uuid('product_id')->nullable()->index();
            $t->string('template_key', 40)->default('classic');
            $t->string('mode', 10)->default('builder'); // builder = blocks, html = pasted code
            $t->string('status', 12)->default('draft'); // draft | published
            $t->json('content')->nullable(); // { theme: {...}, blocks: [ {id,type,variant,props} ] }
            $t->mediumText('custom_html')->nullable();
            $t->string('seo_title', 200)->nullable();
            $t->string('seo_description', 400)->nullable();
            $t->string('og_image', 500)->nullable();
            $t->boolean('noindex')->default(false);
            $t->unsignedInteger('views')->default(0);
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_pages');
    }
};
