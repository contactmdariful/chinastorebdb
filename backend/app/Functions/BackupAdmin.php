<?php

namespace App\Functions;

use App\Support\Backup\Backup;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Backups for the admin (/functions/v1/backup), admins only (a database backup holds every customer's details).
 *  - list:     the backup files, when the last good one was made, any error.
 *  - run:      ask for a database backup now (the scheduler makes it within a minute).
 *  - download: one backup file.
 */
final class BackupAdmin extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        if (array_intersect($request->user()->access()->roles, ['admin', 'super_admin']) === []) {
            return $this->json(['error' => 'Only an admin can use backups'], 403);
        }
        $b = json_decode($request->getContent(), true);
        $b = is_array($b) ? $b : [];

        return match ((string) ($b['action'] ?? '')) {
            'list' => $this->json($this->overview()),
            'run' => $this->run(),
            'download' => $this->download((string) ($b['file'] ?? '')),
            default => $this->json(['error' => 'Invalid action'], 400),
        };
    }

    private function overview(): array
    {
        $free = @disk_free_space(Backup::dir());

        return ['files' => Backup::files(), 'state' => Backup::state() + ['stale' => Backup::stale()], 'disk_free' => $free === false ? null : (int) $free,
            'can_zip' => class_exists(\ZipArchive::class), 'can_gzip' => function_exists('gzopen')];
    }

    private function run(): Response
    {
        $s = Backup::state();
        $asked = $s['requested_at'] ?? null;
        if ($asked && now('UTC')->diffInMinutes(\Illuminate\Support\Carbon::parse($asked, 'UTC'), true) < 15) {
            return $this->json($this->overview());
        }
        Backup::putState(['requested_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return $this->json($this->overview());
    }

    private function download(string $name): Response
    {
        $path = Backup::path($name);
        if (! $path) {
            return $this->json(['error' => 'No such backup'], 404);
        }
        $r = new BinaryFileResponse($path, 200, $this->cors() + ['Cache-Control' => 'no-store']);
        $r->setContentDisposition('attachment', $name);

        return $r;
    }
}
