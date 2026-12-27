<?php

namespace App\Support\Backup;

use App\Support\WhatsApp\WhatsApp;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Database and upload backups kept on the server (outside the public folder) and downloadable by admins.
 *
 * The database is written as a plain SQL file (gzip) by PHP itself, so it needs no mysqldump: for each table the
 * CREATE statement and the rows in multi-row INSERTs, one statement per line, read from one consistent snapshot.
 * Generated columns are not written (they are computed). Every file ends with a row-count footer so it can be
 * checked later; restore() reads the same file back (used by the restore test and for a real restore).
 */
final class Backup
{
    public const SETTING = 'backup_state';

    private const SKIP_TABLES = ['cache', 'cache_locks', 'sessions', 'jobs', 'job_batches', 'failed_jobs'];

    private const KEEP = ['daily' => 7, 'weekly' => 5, 'manual' => 3, 'uploads' => 2];

    public static function dir(): string
    {
        $d = storage_path('app/backups');
        if (! is_dir($d)) {
            @mkdir($d, 0750, true);
        }
        // Never served: a web server rule in case the folder is ever mapped by mistake.
        if (is_dir($d) && ! is_file($d.'/.htaccess')) {
            @file_put_contents($d.'/.htaccess', "Require all denied\nDeny from all\n");
        }

        return $d;
    }

    // ---- state ------------------------------------------------------------------------------------------------------

    public static function state(): array
    {
        $s = json_decode((string) DB::table('site_settings')->where('key', self::SETTING)->value('value'), true);

        return is_array($s) ? $s : [];
    }

    public static function putState(array $patch): array
    {
        $s = array_merge(self::state(), $patch);
        $json = json_encode($s);
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        if (! DB::table('site_settings')->where('key', self::SETTING)->update(['value' => $json, 'updated_at' => $now])
            && ! DB::table('site_settings')->where('key', self::SETTING)->exists()) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => self::SETTING, 'value' => $json, 'updated_at' => $now]);
        }

        return $s;
    }

    // ---- database dump ----------------------------------------------------------------------------------------------

    /** @return array{tables: array<string,int>, rows: int, bytes: int} */
    public static function dumpDatabase(string $path): array
    {
        if (! function_exists('gzopen')) {
            throw new \RuntimeException('The PHP zlib extension is missing');
        }
        @set_time_limit(0);
        $gz = gzopen($path, 'wb6');
        if (! $gz) {
            throw new \RuntimeException('Cannot write the backup file');
        }
        $pdo = DB::getPdo();
        $db = DB::connection()->getDatabaseName();
        $w = fn (string $s) => gzwrite($gz, $s."\n");
        $w('-- Zabely database backup '.now('UTC')->format('Y-m-d H:i:s').' UTC');
        $w('SET NAMES utf8mb4;');
        $w("SET time_zone='+00:00';");
        $w('SET FOREIGN_KEY_CHECKS=0;');
        $w("SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';");
        $quote = function ($v) use ($pdo): string {
            if ($v === null) {
                return 'NULL';
            }
            if (is_bool($v)) {
                return $v ? '1' : '0';
            }
            if (is_int($v) || is_float($v)) {
                return (string) $v;
            }
            $v = (string) $v;
            if ($v === '') {
                return "''";
            }

            return mb_check_encoding($v, 'UTF-8') ? $pdo->quote($v) : '0x'.bin2hex($v);
        };

        $session = DB::selectOne('select @@session.time_zone as tz, @@session.sql_mode as mode');
        DB::statement("SET time_zone='+00:00'");
        DB::beginTransaction();
        $counts = [];
        $total = 0;
        try {
            $tables = collect(DB::select("select table_name as t from information_schema.tables where table_schema = ? and table_type = 'BASE TABLE' order by table_name", [$db]))
                ->pluck('t')->reject(fn ($t) => in_array($t, self::SKIP_TABLES, true))->values()->all();
            foreach ($tables as $t) {
                $create = (array) (DB::select('show create table `'.str_replace('`', '``', $t).'`')[0] ?? []);
                $ddl = (string) ($create['Create Table'] ?? array_values($create)[1] ?? '');
                $w('DROP TABLE IF EXISTS `'.$t.'`;');
                $w(preg_replace('/\s*\n\s*/', ' ', $ddl).';');
                $cols = collect(DB::select("select column_name as c from information_schema.columns where table_schema = ? and table_name = ? and coalesce(generation_expression, '') = '' order by ordinal_position", [$db, $t]))
                    ->pluck('c')->all();
                $pk = collect(DB::select("select column_name as c from information_schema.key_column_usage where table_schema = ? and table_name = ? and constraint_name = 'PRIMARY' order by ordinal_position", [$db, $t]))
                    ->pluck('c')->all();
                $list = implode(',', array_map(fn ($c) => '`'.str_replace('`', '``', $c).'`', $cols));
                $n = 0;
                $offset = 0;
                do {
                    $q = DB::table($t)->select($cols);
                    foreach ($pk ?: [$cols[0]] as $c) {
                        $q->orderBy($c);
                    }
                    $rows = $q->offset($offset)->limit(100)->get();
                    if ($rows->isNotEmpty()) {
                        $values = [];
                        foreach ($rows as $r) {
                            $values[] = '('.implode(',', array_map(fn ($c) => $quote($r->$c), $cols)).')';
                        }
                        $w('INSERT INTO `'.$t.'` ('.$list.') VALUES '.implode(',', $values).';');
                        $n += $rows->count();
                    }
                    $offset += 100;
                } while ($rows->count() === 100);
                $w('-- rows '.$t.'='.$n);
                $counts[$t] = $n;
                $total += $n;
            }
        } finally {
            DB::rollBack();
            DB::statement('SET time_zone = ?', [$session->tz]);
        }
        $w('SET FOREIGN_KEY_CHECKS=1;');
        $w('-- end tables='.count($counts).' rows='.$total);
        gzclose($gz);

        return ['tables' => $counts, 'rows' => $total, 'bytes' => (int) filesize($path)];
    }

    /** Reads a dump back: gzip intact, has its end footer, and the row counts it states. */
    public static function verify(string $path): array
    {
        $gz = @gzopen($path, 'rb');
        if (! $gz) {
            return ['ok' => false, 'error' => 'Cannot open the file'];
        }
        $rows = 0;
        $tables = 0;
        $end = null;
        $counted = 0;
        foreach (self::lines($gz) as $line) {
            if (str_starts_with($line, '-- rows ')) {
                $rows += (int) substr($line, strrpos($line, '=') + 1);
                $tables++;
            } elseif (str_starts_with($line, '-- end ')) {
                $end = $line;
            } elseif (str_starts_with($line, 'INSERT INTO ')) {
                $counted++;
            }
        }
        $ok = gzeof($gz);
        gzclose($gz);
        if (! $ok || $end === null) {
            return ['ok' => false, 'error' => 'The file is cut short or damaged'];
        }
        if ($end !== '-- end tables='.$tables.' rows='.$rows) {
            return ['ok' => false, 'error' => 'The row counts do not match the footer'];
        }

        return ['ok' => true, 'tables' => $tables, 'rows' => $rows];
    }

    /** Loads a dump into the current database (drops and recreates its tables). */
    public static function restore(string $path): array
    {
        @set_time_limit(0);
        $check = self::verify($path);
        if (! $check['ok']) {
            throw new \RuntimeException('Backup file is not usable: '.$check['error']);
        }
        $gz = gzopen($path, 'rb');
        $n = 0;
        $session = DB::selectOne('select @@session.time_zone as tz, @@session.sql_mode as mode');
        try {
            foreach (self::lines($gz) as $line) {
                if ($line === '' || str_starts_with($line, '--')) {
                    continue;
                }
                DB::unprepared($line);
                $n++;
            }
        } finally {
            gzclose($gz);
            DB::statement('SET time_zone = ?', [$session->tz]);
            DB::statement('SET sql_mode = ?', [$session->mode]);
            DB::statement('SET FOREIGN_KEY_CHECKS = 1');
        }

        return ['statements' => $n] + $check;
    }

    /** Lines of a gz stream, however long. */
    private static function lines($gz): \Generator
    {
        $buf = '';
        while (! gzeof($gz)) {
            $chunk = gzread($gz, 1 << 20);
            if ($chunk === false) {
                return;
            }
            $buf .= $chunk;
            while (($p = strpos($buf, "\n")) !== false) {
                yield substr($buf, 0, $p);
                $buf = substr($buf, $p + 1);
            }
        }
        if ($buf !== '') {
            yield $buf;
        }
    }

    // ---- uploads ----------------------------------------------------------------------------------------------------

    /** @return array{files: int, bytes: int} */
    public static function zipUploads(string $path, int $maxBytes = 1_500_000_000): array
    {
        if (! class_exists(\ZipArchive::class)) {
            throw new \RuntimeException('The PHP zip extension is missing');
        }
        $root = storage_path('app/public');
        if (! is_dir($root)) {
            throw new \RuntimeException('No uploads folder');
        }
        @set_time_limit(0);
        $zip = new \ZipArchive;
        if ($zip->open($path, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            throw new \RuntimeException('Cannot write the uploads file');
        }
        $files = 0;
        $bytes = 0;
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS)) as $f) {
            if (! $f->isFile() || $f->isLink()) {
                continue;
            }
            $bytes += $f->getSize();
            if ($bytes > $maxBytes) {
                $zip->close();
                @unlink($path);
                throw new \RuntimeException('The uploads folder is bigger than '.round($maxBytes / 1e9, 1).' GB: back it up another way');
            }
            $zip->addFile($f->getPathname(), ltrim(substr($f->getPathname(), strlen($root)), '/\\'));
            $files++;
        }
        $zip->close();

        return ['files' => $files, 'bytes' => $bytes];
    }

    // ---- runs -------------------------------------------------------------------------------------------------------

    /** One database backup of the given kind (daily / weekly / manual). Records the result and prunes old files. */
    public static function run(string $kind = 'daily', bool $withUploads = false): array
    {
        $dir = self::dir();
        $free = @disk_free_space($dir);
        if ($free !== false && $free < 300_000_000) {
            return self::fail('Less than 300 MB free on the server disk');
        }
        $stamp = now('Asia/Dhaka')->format('Ymd-His');
        $file = "db-$kind-$stamp.sql.gz";
        try {
            $r = self::dumpDatabase($dir.'/'.$file.'.part');
            rename($dir.'/'.$file.'.part', $dir.'/'.$file);
            $v = self::verify($dir.'/'.$file);
            if (! $v['ok'] || $v['rows'] !== $r['rows']) {
                @unlink($dir.'/'.$file);
                throw new \RuntimeException('The new backup did not pass its check');
            }
            file_put_contents($dir.'/'.$file.'.json', json_encode(['created_at' => now('UTC')->format('Y-m-d H:i:s'), 'kind' => $kind, 'tables' => count($r['tables']), 'rows' => $r['rows'], 'bytes' => $r['bytes']]));
            $upload = null;
            if ($withUploads) {
                try {
                    $u = 'uploads-'.$stamp.'.zip';
                    $z = self::zipUploads($dir.'/'.$u);
                    file_put_contents($dir.'/'.$u.'.json', json_encode(['created_at' => now('UTC')->format('Y-m-d H:i:s'), 'kind' => 'uploads', 'files' => $z['files'], 'bytes' => (int) filesize($dir.'/'.$u)]));
                    $upload = $u;
                } catch (\Throwable $e) {
                    self::putState(['uploads_error' => $e->getMessage(), 'uploads_error_at' => now('UTC')->format('Y-m-d H:i:s')]);
                }
            }
            self::prune();
            self::putState(['last_ok_at' => now('UTC')->format('Y-m-d H:i:s'), 'last_file' => $file, 'last_error' => null, 'requested_at' => null]
                + ($upload ? ['last_uploads_file' => $upload, 'uploads_error' => null] : []));

            return ['ok' => true, 'file' => $file, 'rows' => $r['rows'], 'bytes' => $r['bytes'], 'uploads' => $upload];
        } catch (\Throwable $e) {
            @unlink($dir.'/'.$file.'.part');
            report($e);

            return self::fail($e->getMessage());
        }
    }

    private static function fail(string $message): array
    {
        self::putState(['last_error' => $message, 'last_error_at' => now('UTC')->format('Y-m-d H:i:s'), 'requested_at' => null]);
        try {
            foreach (WhatsApp::adminPhones() as $phone) {
                WhatsApp::queue('security', 'backup-failed:'.now('UTC')->format('Ymd').':'.$phone, $phone, 'Backup failed: '.$message.'. Open Settings → Backups to check.');
            }
        } catch (\Throwable $e) {
            report($e);
        }

        return ['ok' => false, 'error' => $message];
    }

    /** The scheduler: a requested "Back up now" runs once. */
    public static function runIfRequested(): void
    {
        if (self::state()['requested_at'] ?? null) {
            self::run('manual', false);
        }
    }

    /** The nightly run: daily, plus a weekly copy and the uploads on Sundays (Dhaka). */
    public static function nightly(): array
    {
        $sunday = now('Asia/Dhaka')->isSunday();
        $r = self::run($sunday ? 'weekly' : 'daily', $sunday);
        if ($sunday && ($r['ok'] ?? false)) {
            $dir = self::dir();
            @copy($dir.'/'.$r['file'], $dir.'/'.str_replace('db-weekly-', 'db-daily-', $r['file']));
            @copy($dir.'/'.$r['file'].'.json', $dir.'/'.str_replace('db-weekly-', 'db-daily-', $r['file']).'.json');
            self::prune();
        }

        return $r;
    }

    // ---- files ------------------------------------------------------------------------------------------------------

    /** @return list<array{name: string, kind: string, bytes: int, created_at: string, rows: ?int}> newest first */
    public static function files(): array
    {
        $out = [];
        foreach (glob(self::dir().'/{db-*.sql.gz,uploads-*.zip}', GLOB_BRACE) ?: [] as $p) {
            $name = basename($p);
            $meta = is_file($p.'.json') ? (json_decode((string) file_get_contents($p.'.json'), true) ?: []) : [];
            $kind = str_starts_with($name, 'uploads-') ? 'uploads' : (preg_match('/^db-(\w+)-/', $name, $m) ? $m[1] : 'daily');
            $out[] = ['name' => $name, 'kind' => $kind, 'bytes' => (int) filesize($p), 'created_at' => $meta['created_at'] ?? gmdate('Y-m-d H:i:s', (int) filemtime($p)), 'rows' => $meta['rows'] ?? null];
        }
        usort($out, fn ($a, $b) => strcmp($b['created_at'], $a['created_at']) ?: strcmp($b['name'], $a['name']));

        return $out;
    }

    /** Full path of a listed backup file (no path tricks), or null. */
    public static function path(string $name): ?string
    {
        if (! preg_match('/^(db-[a-z]+-\d{8}-\d{6}\.sql\.gz|uploads-\d{8}-\d{6}\.zip)$/', $name)) {
            return null;
        }
        $p = self::dir().'/'.$name;

        return is_file($p) ? $p : null;
    }

    public static function prune(): void
    {
        $by = [];
        foreach (self::files() as $f) {
            $by[$f['kind']][] = $f;
        }
        foreach (self::KEEP as $kind => $keep) {
            foreach (array_slice($by[$kind] ?? [], $keep) as $f) {
                @unlink(self::dir().'/'.$f['name']);
                @unlink(self::dir().'/'.$f['name'].'.json');
            }
        }
    }

    /** Is the newest good backup too old? (more than 36 hours) */
    public static function stale(): bool
    {
        $at = self::state()['last_ok_at'] ?? null;

        return ! $at || now('UTC')->diffInHours(\Illuminate\Support\Carbon::parse($at, 'UTC'), true) > 36;
    }
}
