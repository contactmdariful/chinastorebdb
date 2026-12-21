<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Read-only: finds every row whose text or JSON columns contain any of the given strings. */
class ScanText extends Command
{
    protected $signature = 'zabely:scan-text {needle* : Text to look for, e.g. qafely.com}';

    protected $description = 'List table.column hits for strings (old domains, test hosts) across the whole database';

    public function handle(): int
    {
        $hits = 0;
        foreach (array_column(Schema::getTables(), 'name') as $table) {
            if (in_array($table, ['cache', 'cache_locks', 'sessions', 'jobs', 'failed_jobs', 'job_batches', 'migrations'], true)) {
                continue;
            }
            foreach (Schema::getColumns($table) as $c) {
                if (! preg_match('/char|text|json/i', $c['type_name'])) {
                    continue;
                }
                foreach ($this->argument('needle') as $needle) {
                    $q = DB::table($table)->whereRaw('`'.$c['name'].'` like ?', ['%'.addcslashes($needle, '%_\\').'%']);
                    $n = (clone $q)->count();
                    if ($n) {
                        $hits += $n;
                        $sample = (string) (clone $q)->value($c['name']);
                        $at = stripos($sample, $needle);
                        $this->line(sprintf('HIT %s.%s  %d row(s)  "%s"  …%s…', $table, $c['name'], $n, $needle,
                            str_replace("\n", ' ', substr($sample, max(0, $at - 60), 140))));
                    }
                }
            }
        }
        $this->line($hits ? "TOTAL $hits hit(s)" : 'TOTAL 0 hits: none of these strings is stored anywhere');

        return self::SUCCESS;
    }
}
