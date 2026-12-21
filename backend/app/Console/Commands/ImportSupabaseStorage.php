<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/**
 * Downloads every file from the Supabase public buckets (product-images, branding,
 * product-description-images) into storage/app/public/<bucket>/<path>, served at
 * <APP_URL>/storage/<bucket>/<path> — the same path that zabely:import-supabase writes into the data.
 * Already-downloaded files with the same size are skipped, so it can be re-run.
 */
class ImportSupabaseStorage extends Command
{
    protected $signature = 'zabely:import-storage {--supabase-url= : Supabase project URL (default SUPABASE_URL)}';

    protected $description = 'Copy all public files (product images, logos…) from Supabase Storage';

    public function handle(): int
    {
        $base = rtrim((string) ($this->option('supabase-url') ?: env('SUPABASE_URL', '')), '/');
        if ($base === '') {
            $this->error('Set SUPABASE_URL (e.g. https://<project>.supabase.co).');

            return self::FAILURE;
        }
        $disk = Storage::disk('public');
        $files = DB::connection('supabase')->select(<<<'SQL'
            select o.bucket_id, o.name, coalesce((o.metadata->>'size')::bigint, -1) as size
              from storage.objects o join storage.buckets b on b.id = o.bucket_id
             where b.public and o.name not like '%/.emptyFolderPlaceholder'
             order by o.bucket_id, o.name
        SQL);

        $done = $skipped = $failed = 0;
        foreach ($files as $f) {
            $path = $f->bucket_id.'/'.$f->name;
            if ($disk->exists($path) && ($f->size < 0 || $disk->size($path) === (int) $f->size)) {
                $skipped++;

                continue;
            }
            $url = $base.'/storage/v1/object/public/'.rawurlencode($f->bucket_id).'/'
                .implode('/', array_map('rawurlencode', explode('/', $f->name)));
            $res = Http::timeout(60)->retry(2, 1000, throw: false)->get($url);
            if (! $res->successful()) {
                $failed++;
                $this->warn('  failed (HTTP '.$res->status().'): '.$path);

                continue;
            }
            $disk->put($path, $res->body());
            $done++;
        }

        $this->info(sprintf('Files: %d downloaded, %d already present, %d failed (of %d).', $done, $skipped, $failed, count($files)));

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
