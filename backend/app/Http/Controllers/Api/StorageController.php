<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Supabase Storage subset used by the site: upload/update/remove (staff only, like the storage RLS policies),
 * public download, and image resizing (render/image) for thumbnails. Files live in storage/app/public/<bucket>/<path>.
 */
class StorageController extends Controller
{
    /** bucket => [max bytes|null, allowed mime types|null] (from Supabase storage.buckets) */
    private const BUCKETS = [
        'product-images' => [null, null],
        'branding' => [null, null],
        // Team photos (Team → Edit profile, My Profile). The live bucket existed; it was missing here,
        // so every photo upload answered "Bucket not found".
        'team-avatars' => [5242880, ['image/webp', 'image/jpeg', 'image/png', 'image/gif']],
        'product-description-images' => [2097152, ['image/webp', 'image/jpeg', 'image/png', 'image/gif']],
    ];

    private function err(int $status, string $error, string $message): Response
    {
        return response()->json(['statusCode' => (string) $status, 'error' => $error, 'message' => $message], $status);
    }

    private function cleanPath(string $path): ?string
    {
        $path = trim(str_replace('\\', '/', $path), '/');
        if ($path === '' || str_contains($path, '..') || preg_match('#(^|/)\.#', $path) || strlen($path) > 900) {
            return null;
        }

        return $path;
    }

    /**
     * supabase.storage.from(bucket).list(prefix, {limit, offset, sortBy, search}) — the admin media library.
     * Files and folders directly inside the prefix. Staff only; anyone else gets [] (RLS hides every row).
     */
    public function list(Request $request, string $bucket): Response
    {
        if (! isset(self::BUCKETS[$bucket])) {
            return $this->err(404, 'Bucket not found', 'Bucket not found');
        }
        if (! $request->user()?->access()->isStaff()) {
            return response()->json([]);
        }
        $prefix = trim((string) $request->input('prefix', ''), '/');
        if ($prefix !== '' && $this->cleanPath($prefix) === null) {
            return response()->json([]);
        }
        $limit = max(1, min(1000, (int) $request->input('limit', 100)));
        $offset = max(0, (int) $request->input('offset', 0));
        $search = (string) $request->input('search', '');
        $sort = (array) $request->input('sortBy', []);
        $column = in_array($sort['column'] ?? 'name', ['name', 'created_at', 'updated_at', 'last_accessed_at'], true) ? ($sort['column'] ?? 'name') : 'name';
        $desc = strtolower((string) ($sort['order'] ?? 'asc')) === 'desc';

        $disk = Storage::disk('public');
        $dir = $prefix === '' ? $bucket : "$bucket/$prefix";
        $items = [];
        foreach ($disk->directories($dir) as $d) {
            $items[] = ['name' => basename($d), 'id' => null, 'updated_at' => null, 'created_at' => null, 'last_accessed_at' => null, 'metadata' => null];
        }
        foreach ($disk->files($dir) as $f) {
            $name = basename($f);
            if (str_starts_with($name, '.')) {
                continue;
            }
            $at = gmdate('Y-m-d\TH:i:s.v\Z', $disk->lastModified($f));
            $size = $disk->size($f);
            $mime = $disk->mimeType($f) ?: 'application/octet-stream';
            $items[] = ['name' => $name, 'id' => $this->objectId($bucket, $f), 'updated_at' => $at, 'created_at' => $at, 'last_accessed_at' => $at,
                'metadata' => ['eTag' => '"'.md5_file($disk->path($f)).'"', 'size' => $size, 'mimetype' => $mime, 'cacheControl' => 'max-age=31536000',
                    'lastModified' => $at, 'contentLength' => $size, 'httpStatusCode' => 200]];
        }
        if ($search !== '') {
            $items = array_values(array_filter($items, fn ($i) => str_contains(strtolower($i['name']), strtolower($search))));
        }
        usort($items, function ($a, $b) use ($column, $desc) {
            $r = $column === 'name' ? strcmp($a['name'], $b['name']) : (strcmp((string) $a[$column], (string) $b[$column]) ?: strcmp($a['name'], $b['name']));

            return $desc ? -$r : $r;
        });

        return response()->json(array_slice($items, $offset, $limit));
    }

    /** team-avatars: admins manage every photo; other team members only their own folder (<user id>/…). */
    private function mayWrite(Request $request, string $bucket, string $path): bool
    {
        if ($bucket !== 'team-avatars') {
            return true;
        }
        $user = $request->user();
        if ($user->access()->hasRole('super_admin', 'admin')) {
            return true;
        }

        return str_starts_with($path, $user->id.'/');
    }

    /** Stable id for a stored file (Supabase rows have a uuid; here derived from bucket + path). */
    private function objectId(string $bucket, string $path): string
    {
        $h = md5("$bucket/$path");

        return substr($h, 0, 8).'-'.substr($h, 8, 4).'-4'.substr($h, 13, 3).'-a'.substr($h, 17, 3).'-'.substr($h, 20, 12);
    }

    public function upload(Request $request, string $bucket, string $path): Response
    {
        if (! isset(self::BUCKETS[$bucket])) {
            return $this->err(404, 'Bucket not found', 'Bucket not found');
        }
        if (! $request->user()?->access()->isStaff()) {
            return $this->err(403, 'Unauthorized', 'new row violates row-level security policy');
        }
        $path = $this->cleanPath($path) ?? abort(400);
        if (! $this->mayWrite($request, $bucket, $path)) {
            return $this->err(403, 'Unauthorized', 'new row violates row-level security policy');
        }
        // supabase-js sends the file in a multipart field named "" which PHP silently drops; the frontend client
        // renames it to "file" (frontend/src/integrations/supabase/client.ts). Never store an empty object.
        $file = collect($request->allFiles())->flatten()->first();
        $multipart = str_starts_with(strtolower((string) $request->header('Content-Type')), 'multipart/');
        if ($multipart && ! $file) {
            return $this->err(400, 'invalid_request', 'No file found in the upload');
        }
        $bytes = $file ? (string) file_get_contents($file->getRealPath()) : $request->getContent();
        if ($bytes === '') {
            return $this->err(400, 'invalid_request', 'Empty upload');
        }
        $mime = $file ? ($file->getMimeType() ?: $file->getClientMimeType()) : (string) $request->header('Content-Type', 'application/octet-stream');
        [$max, $types] = self::BUCKETS[$bucket];
        if ($max !== null && strlen($bytes) > $max) {
            return $this->err(413, 'Payload too large', 'The object exceeded the maximum allowed size');
        }
        if ($types !== null && ! in_array(strtolower(explode(';', $mime)[0]), $types, true)) {
            return $this->err(415, 'invalid_mime_type', "mime type $mime is not supported");
        }
        $key = "$bucket/$path";
        $upsert = $request->isMethod('PUT') || $request->header('x-upsert') === 'true';
        if (! $upsert && Storage::disk('public')->exists($key)) {
            return $this->err(409, 'Duplicate', 'The resource already exists');
        }
        Storage::disk('public')->put($key, $bytes);

        return response()->json(['Key' => $key, 'Id' => (string) Str::uuid()]);
    }

    /** supabase.storage.from(bucket).remove([paths]) → DELETE /object/{bucket} {prefixes: [...]} */
    public function remove(Request $request, string $bucket): Response
    {
        if (! isset(self::BUCKETS[$bucket])) {
            return $this->err(404, 'Bucket not found', 'Bucket not found');
        }
        if (! $request->user()?->access()->isStaff()) {
            return response()->json([]);
        }
        $removed = [];
        foreach ((array) $request->input('prefixes', []) as $p) {
            $p = $this->cleanPath((string) $p);
            if ($p !== null && $this->mayWrite($request, $bucket, $p) && Storage::disk('public')->delete("$bucket/$p")) {
                $removed[] = ['name' => $p, 'bucket_id' => $bucket];
            }
        }

        return response()->json($removed);
    }

    public function show(string $bucket, string $path): Response
    {
        $path = $this->cleanPath($path);
        if (! isset(self::BUCKETS[$bucket]) || $path === null || ! Storage::disk('public')->exists("$bucket/$path")) {
            return $this->err(404, 'not_found', 'Object not found');
        }

        return response()->file(Storage::disk('public')->path("$bucket/$path"), ['Cache-Control' => 'public, max-age=31536000, immutable']);
    }

    /** /render/image/public/{bucket}/{path}?width=&height=&quality=&resize=cover|contain|fill — cached WebP. */
    public function render(Request $request, string $bucket, string $path): Response
    {
        $path = $this->cleanPath($path);
        $disk = Storage::disk('public');
        if (! isset(self::BUCKETS[$bucket]) || $path === null || ! $disk->exists("$bucket/$path")) {
            return $this->err(404, 'not_found', 'Object not found');
        }
        $w = min(2500, max(0, (int) $request->query('width', 0)));
        $h = min(2500, max(0, (int) $request->query('height', 0)));
        $quality = min(100, max(20, (int) $request->query('quality', 80)));
        $mode = in_array($request->query('resize'), ['contain', 'fill'], true) ? $request->query('resize') : 'cover';
        $source = $disk->path("$bucket/$path");
        if (($w === 0 && $h === 0) || ! function_exists('imagecreatefromstring') || ! function_exists('imagewebp')) {
            return response()->file($source, ['Cache-Control' => 'public, max-age=31536000, immutable']);
        }
        $cacheKey = "render-cache/$bucket/".sha1($path.'|'.filemtime($source)."|$w|$h|$quality|$mode").'.webp';
        if (! $disk->exists($cacheKey)) {
            $img = @imagecreatefromstring((string) file_get_contents($source));
            if (! $img) {
                return response()->file($source);
            }
            $sw = imagesx($img);
            $sh = imagesy($img);
            [$tw, $th] = [$w ?: (int) round($sw * $h / $sh), $h ?: (int) round($sh * $w / $sw)];
            if ($tw >= $sw && $th >= $sh && $mode !== 'fill') {
                [$tw, $th] = [$sw, $sh]; // never upscale
            }
            $dst = imagecreatetruecolor($tw, $th);
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            [$sx, $sy, $cw, $ch] = [0, 0, $sw, $sh];
            if ($mode === 'cover' && $w && $h) {
                $scale = max($tw / $sw, $th / $sh);
                [$cw, $ch] = [(int) round($tw / $scale), (int) round($th / $scale)];
                [$sx, $sy] = [(int) (($sw - $cw) / 2), (int) (($sh - $ch) / 2)];
            } elseif ($mode === 'contain' && $w && $h) {
                $scale = min($tw / $sw, $th / $sh);
                [$tw, $th] = [(int) round($sw * $scale), (int) round($sh * $scale)];
                $dst = imagecreatetruecolor($tw, $th);
                imagealphablending($dst, false);
                imagesavealpha($dst, true);
            }
            imagecopyresampled($dst, $img, 0, 0, $sx, $sy, $tw, $th, $cw, $ch);
            ob_start();
            imagewebp($dst, null, $quality);
            $disk->put($cacheKey, (string) ob_get_clean());
            imagedestroy($img);
            imagedestroy($dst);
        }

        return response()->file($disk->path($cacheKey), ['Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=31536000, immutable']);
    }
}
