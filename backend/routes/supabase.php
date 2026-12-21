<?php

use App\Http\Controllers\Api\FunctionsController;
use App\Http\Controllers\Api\GoTrueController;
use App\Http\Controllers\Api\RecoveryController;
use App\Http\Controllers\Api\RestController;
use App\Http\Controllers\Api\RpcController;
use App\Http\Controllers\Api\StorageController;
use Illuminate\Support\Facades\Route;

/*
| Supabase-compatible HTTP API (see docs/SUPABASE-COMPAT-API.md). No /api prefix: supabase-js calls
| {SUPABASE_URL}/auth/v1/..., /rest/v1/..., /functions/v1/..., /storage/v1/...
*/

Route::prefix('auth/v1')->group(function () {
    Route::post('token', [GoTrueController::class, 'token']);
    Route::get('user', [GoTrueController::class, 'user']);
    Route::put('user', [GoTrueController::class, 'updateUser']);
    Route::post('logout', [GoTrueController::class, 'logout']);
    Route::post('recover', [RecoveryController::class, 'recover'])->middleware('throttle:10,1');
    Route::get('verify', [RecoveryController::class, 'verify']);
});

Route::prefix('rest/v1')->group(function () {
    Route::match(['GET', 'POST'], 'rpc/{fn}', [RpcController::class, 'handle'])->where('fn', '[a-z_][a-z0-9_]*');
    Route::match(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'], '{table}', [RestController::class, 'handle'])
        ->where('table', '[a-z_][a-z0-9_]*');
});

Route::prefix('storage/v1')->group(function () {
    Route::post('object/list/{bucket}', [StorageController::class, 'list']);
    Route::get('object/public/{bucket}/{path}', [StorageController::class, 'show'])->where('path', '.*');
    Route::get('render/image/public/{bucket}/{path}', [StorageController::class, 'render'])->where('path', '.*');
    Route::match(['POST', 'PUT'], 'object/{bucket}/{path}', [StorageController::class, 'upload'])->where('path', '.*');
    Route::delete('object/{bucket}', [StorageController::class, 'remove']);
});

Route::match(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], 'functions/v1/{name}/{subpath?}', [FunctionsController::class, 'handle'])
    ->where('name', '[a-z0-9-]+')->where('subpath', '.*');

// Home page: the app shell with banners, the banner photo preload and the first-screen snapshot (see the controller).
Route::get('/', [\App\Http\Controllers\HomePageController::class, 'show']);

// Product pages: the app shell with the product, its first photo preload and link-preview tags (see the controller).
Route::get('product/{slug}', [\App\Http\Controllers\ProductPageController::class, 'show'])->where('slug', '[^/]+');

// Landing pages: the app shell plus the early tracking hints (see the controller).
Route::get('lp/{slug}', [\App\Http\Controllers\LandingPageController::class, 'show'])->where('slug', '[^/]+');

// robots.txt names https://chinastorebdb.com/sitemap.xml.
Route::get('sitemap.xml', fn () => response(\App\Functions\GenerateSitemap::xml(), 200, ['Content-Type' => 'application/xml', 'Cache-Control' => 'public, max-age=3600']));

// Site icons from Admin → Settings → Branding (see BrandIconController)
foreach (['favicon.ico', 'favicon.png', 'apple-touch-icon.png', 'pwa-512x512.png', 'icon-192.png'] as $icon) {
    Route::get($icon, \App\Http\Controllers\BrandIconController::class);
}

// Visitor region in Cloudflare's /cdn-cgi/trace format (the storefront's consent and Pixel rules read it)
// The theme colours as a small stylesheet that the page head links (render-blocking, so the first paint has them).
Route::get('theme-vars', function () {
    $css = \App\Support\Theme\ThemeCss::css();

    return response($css, 200, ['Content-Type' => 'text/css; charset=UTF-8', 'Cache-Control' => 'no-cache', 'ETag' => '"'.md5($css).'"']);
});
Route::get('cdn-cgi/trace', \App\Http\Controllers\TraceController::class);
