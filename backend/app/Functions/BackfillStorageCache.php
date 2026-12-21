<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/**
 * supabase/functions/backfill-storage-cache rewrote old Supabase Storage objects so they carried a long
 * Cache-Control. Here every stored file is already served with "public, max-age=31536000, immutable"
 * (StorageController), so nothing needs rewriting: the same report comes back with updated = 0.
 */
final class BackfillStorageCache extends EdgeFunction
{
    private const DEFAULT_BUCKETS = ['product-images', 'branding', 'team-avatars'];

    public function handle(Request $request, string $subpath): Response
    {
        try {
            if (! $request->header('Authorization')) {
                return $this->json(['error' => 'No authorization header'], 401);
            }
            $user = $request->user();
            if (! $user) {
                return $this->json(['error' => 'Unauthorized'], 401);
            }
            $roles = DB::table('user_roles')->where('user_id', $user->id)->pluck('role')->all();
            if (! in_array('super_admin', $roles, true) && ! in_array('admin', $roles, true)) {
                return $this->json(['error' => 'Forbidden — admin role required'], 403);
            }
            $requested = self::DEFAULT_BUCKETS;
            $body = json_decode($request->getContent(), true);
            if (is_array($body['buckets'] ?? null) && $body['buckets'] !== []) {
                $requested = array_values(array_filter($body['buckets'], 'is_string'));
            }
            $disk = Storage::disk('public');
            $reports = array_map(function ($bucket) use ($disk) {
                $n = preg_match('/^[A-Za-z0-9_-]+$/', $bucket) && $disk->exists($bucket) ? count($disk->allFiles($bucket)) : 0;

                return ['bucket' => $bucket, 'scanned' => $n, 'updated' => 0, 'skipped' => $n, 'errors' => []];
            }, $requested);

            return $this->json(['ok' => true, 'cache_control' => 'public, max-age=31536000, immutable', 'buckets' => $reports]);
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage()], 500);
        }
    }
}
