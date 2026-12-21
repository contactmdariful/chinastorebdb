<?php

namespace App\Console\Commands;

use App\Support\Import\RowComparator;
use App\Support\Import\SupabaseImportPlan;
use App\Support\Import\ValueConverter;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Proves the copy is complete and exact:
 *  1. same row count in every table,
 *  2. money/stock totals,
 *  3. (deep, default) every row by primary key and every column value, Supabase vs MySQL.
 * Prints only table/column names and row ids (never personal data). Exits non-zero on any difference.
 */
class VerifyImport extends Command
{
    protected $signature = 'zabely:verify-import
        {--site-url= : Same value given to zabely:import-supabase}
        {--supabase-url= : Supabase project URL (default SUPABASE_URL)}
        {--no-deep : Only counts and totals}';

    protected $description = 'Compare Supabase and MySQL: counts, totals and every value of every row';

    private int $problems = 0;

    public function handle(): int
    {
        $source = DB::connection('supabase');
        $target = DB::connection();

        $this->info('0) Schema: nullability and defaults of every column match Supabase');
        $this->schemaCheck($source);

        $this->info('1) Row counts');
        $this->line(sprintf('  %-28s %10s %10s', 'table', 'supabase', 'mysql'));
        $pairs = [['users', 'auth.users where deleted_at is null', 'users']];
        foreach (SupabaseImportPlan::tables() as $t) {
            $pairs[] = [$t, "public.\"$t\"", $t];
        }
        foreach ($pairs as [$label, $from, $to]) {
            $a = (int) $source->selectOne("select count(*) as c from $from")->c;
            $b = (int) $target->table($to)->count();
            $this->report($a === $b, sprintf('  %-28s %10d %10d', $label, $a, $b));
        }

        $this->info('2) Totals');
        foreach (SupabaseImportPlan::checksums() as $table => $columns) {
            foreach ($columns as $col) {
                $a = (string) ($source->selectOne("select coalesce(sum(\"$col\"), 0)::numeric(20,2) as s from public.\"$table\"")->s ?? '0');
                $b = (string) ($target->selectOne("select cast(coalesce(sum(`$col`), 0) as decimal(20,2)) as s from `$table`")->s ?? '0');
                $this->report(bccomp($a, $b, 2) === 0, sprintf('  sum(%s.%s) %s vs %s', $table, $col, $a, $b));
            }
        }

        if (! $this->option('no-deep')) {
            $this->info('3) Every row and every value');
            $converter = new ValueConverter(
                (string) ($this->option('supabase-url') ?: env('SUPABASE_URL', '')),
                $this->option('site-url') ?: null,
            );
            $cmp = new RowComparator;
            $this->deepUsers($source, $target, $converter, $cmp);
            foreach (SupabaseImportPlan::tables() as $table) {
                $this->deepTable($table, $source, $target, $converter, $cmp);
            }
        }

        if ($this->problems) {
            $this->error("{$this->problems} difference(s) found — do not switch over.");

            return self::FAILURE;
        }
        $this->info('Everything matches: counts, totals, and every value of every row.');

        return self::SUCCESS;
    }

    private function schemaCheck($source): void
    {
        $pg = [];
        foreach ($source->select("select table_name, column_name, is_nullable, column_default from information_schema.columns where table_schema = 'public'") as $c) {
            $pg[$c->table_name][$c->column_name] = $c;
        }
        foreach (SupabaseImportPlan::tables() as $table) {
            $issues = [];
            $appDefaults = array_keys(\App\Support\Rest\Defaults::for($table));
            foreach (\Illuminate\Support\Facades\Schema::getColumns($table) as $m) {
                if (! empty($m['generation'])) {
                    continue;
                }
                $p = $pg[$table][$m['name']] ?? null;
                if (! $p) {
                    continue; // column sets are compared by the import itself
                }
                $pgNullable = $p->is_nullable === 'YES';
                if ($pgNullable !== (bool) $m['nullable']) {
                    $issues[] = $m['name'].' nullable '.($pgNullable ? 'yes' : 'no').' vs '.($m['nullable'] ? 'yes' : 'no');
                }
                $handled = $m['default'] !== null || in_array($m['name'], $appDefaults, true)
                    || ($m['name'] === 'id' && str_contains((string) $p->column_default, 'gen_random_uuid'));
                if ($p->column_default !== null && ! $handled) {
                    $issues[] = $m['name'].' has no default (Supabase: '.$p->column_default.')';
                }
            }
            $this->report($issues === [], sprintf('  %-28s %s', $table, $issues ? implode('; ', $issues) : ''));
        }
    }

    private function report(bool $ok, string $line): void
    {
        $this->problems += $ok ? 0 : 1;
        $this->line($line.' '.($ok ? 'OK' : 'MISMATCH'));
    }

    /** @return array<string,string> writable column => MySQL type */
    private function columns(string $table): array
    {
        $cols = [];
        foreach (Schema::getColumns($table) as $c) {
            if (empty($c['generation'])) {
                $cols[$c['name']] = \App\Support\Rest\JsonColumns::type($table, $c['name'], $c['type_name']);
            }
        }

        return $cols;
    }

    /** @return list<string> */
    private function primaryKey(string $table): array
    {
        foreach (Schema::getIndexes($table) as $i) {
            if ($i['primary']) {
                return $i['columns'];
            }
        }

        return ['id'];
    }

    private function deepTable(string $table, $source, $target, ValueConverter $converter, RowComparator $cmp): void
    {
        // Columns added after the move (never in Supabase) are not compared.
        $cols = array_diff_key($this->columns($table), array_flip(\App\Support\Import\SupabaseImportPlan::localOnlyColumns()[$table] ?? []));
        $pk = $this->primaryKey($table);
        $key = fn ($row) => implode('|', array_map(fn ($k) => (string) $row->{$k}, $pk));

        $src = [];
        $select = implode(', ', array_map(fn ($c) => '"'.$c.'"', array_keys($cols)));
        foreach ($source->select("select $select from public.\"$table\"") as $row) {
            $src[$key($row)] = $row;
        }
        $dst = [];
        foreach ($target->table($table)->select(array_keys($cols))->get() as $row) {
            $dst[$key($row)] = $row;
        }

        $missing = array_diff_key($src, $dst);
        $extra = array_diff_key($dst, $src);
        $badCols = [];
        $example = [];
        foreach (array_intersect_key($src, $dst) as $id => $s) {
            $d = $dst[$id];
            foreach ($cols as $col => $type) {
                if (! $cmp->same($converter->convert($s->{$col}, $type), $d->{$col}, $type)) {
                    $badCols[$col] = ($badCols[$col] ?? 0) + 1;
                    $example[$col] ??= $id;
                }
            }
        }

        $ok = ! $missing && ! $extra && ! $badCols;
        $detail = sprintf('  %-28s %5d rows × %2d columns', $table, count($src), count($cols));
        if ($missing) {
            $detail .= ' | missing in MySQL: '.count($missing).' (e.g. '.array_key_first($missing).')';
        }
        if ($extra) {
            $detail .= ' | extra in MySQL: '.count($extra);
        }
        foreach ($badCols as $col => $n) {
            $detail .= " | $col differs in $n row(s) (e.g. {$example[$col]})";
        }
        $this->report($ok, $detail);
    }

    private function deepUsers($source, $target, ValueConverter $converter, RowComparator $cmp): void
    {
        $src = [];
        foreach ($source->select("select id, email, phone, encrypted_password, created_at from auth.users where deleted_at is null") as $u) {
            $src[$u->id] = $u;
        }
        $dst = $target->table('users')->get(['id', 'email', 'phone', 'password', 'created_at'])->keyBy('id');
        $bad = 0;
        $missing = 0;
        foreach ($src as $id => $u) {
            $d = $dst[$id] ?? null;
            if (! $d) {
                $missing++;

                continue;
            }
            $same = ($u->email ?: null) === $d->email
                && ($u->phone ?: null) === $d->phone
                && ($u->encrypted_password ?: null) === $d->password
                && $cmp->same($converter->convert($u->created_at, 'datetime'), $d->created_at, 'datetime');
            $bad += $same ? 0 : 1;
        }
        $extra = count($dst) - (count($src) - $missing);
        $this->report(! $bad && ! $missing && ! $extra,
            sprintf('  %-28s %5d rows (email, phone, password hash, created) | missing %d | different %d | extra %d',
                'users', count($src), $missing, $bad, $extra));
    }
}
