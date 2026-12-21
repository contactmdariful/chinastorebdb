<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/**
 * Site icons from Admin → Settings → Branding: /favicon.ico, /favicon.png, /apple-touch-icon.png,
 * /pwa-512x512.png and /icon-192.png all show the favicon set there (or the square logo), made
 * square at the right size. Browsers, Google and "Add to home screen" ask these fixed addresses,
 * so a static file there (the old Lovable heart) would win over the setting.
 */
class BrandIconController extends Controller
{
    private const SIZES = ['favicon.ico' => 48, 'favicon.png' => 192, 'apple-touch-icon.png' => 180, 'pwa-512x512.png' => 512, 'icon-192.png' => 192];

    public function __invoke(Request $request): Response
    {
        $name = ltrim($request->path(), '/');
        $size = self::SIZES[$name] ?? 192;
        $info = json_decode((string) DB::table('site_settings')->where('key', 'site_info')->value('value'), true);
        $url = is_array($info) ? (($info['favicon_url'] ?? null) ?: ($info['square_logo_url'] ?? null)) : null;

        $source = resource_path('brand/default-icon.png');
        if (is_string($url) && $url !== '') {
            $p = parse_url($url, PHP_URL_PATH) ?: '';
            $local = preg_match('#/storage/v1/object/public/(.+)$#', $p, $m) ? rawurldecode($m[1]) : null;
            if ($local !== null && ! str_contains($local, '..') && Storage::disk('public')->exists($local)) {
                $source = Storage::disk('public')->path($local);
            } elseif (preg_match('#^https?://#i', $url)) {
                return redirect()->away($url, 302)->header('Cache-Control', 'public, max-age=300');
            }
        }

        $white = $name === 'apple-touch-icon.png'; // iOS paints transparency black
        $disk = Storage::disk('local');
        $key = 'icons/'.sha1($source.'|'.@filemtime($source)."|$size|".(int) $white).'.png';
        if (! $disk->exists($key)) {
            $png = $this->square($source, $size, $white);
            if ($png === null) {
                return response()->file($source, ['Cache-Control' => 'public, max-age=3600']);
            }
            $disk->put($key, $png);
        }

        return response()->file($disk->path($key), [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }

    /** The image fitted (not cropped) into a size×size square. */
    private function square(string $file, int $size, bool $white): ?string
    {
        if (! function_exists('imagecreatefromstring')) {
            return null;
        }
        $img = @imagecreatefromstring((string) file_get_contents($file));
        if (! $img) {
            return null;
        }
        $sw = imagesx($img);
        $sh = imagesy($img);
        $scale = min($size / $sw, $size / $sh);
        $tw = max(1, (int) round($sw * $scale));
        $th = max(1, (int) round($sh * $scale));
        $dst = imagecreatetruecolor($size, $size);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, $white ? imagecolorallocatealpha($dst, 255, 255, 255, 0) : imagecolorallocatealpha($dst, 0, 0, 0, 127));
        imagealphablending($dst, true);
        imagecopyresampled($dst, $img, (int) (($size - $tw) / 2), (int) (($size - $th) / 2), 0, 0, $tw, $th, $sw, $sh);
        imagealphablending($dst, false);
        ob_start();
        imagepng($dst, null, 9);
        $out = (string) ob_get_clean();
        imagedestroy($img);
        imagedestroy($dst);

        return $out;
    }
}
