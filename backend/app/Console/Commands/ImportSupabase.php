<?php

namespace App\Console\Commands;

use App\Support\Import\SupabaseImportPlan;
use App\Support\Import\ValueConverter;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

/**
 * Copies every row from the Supabase Postgres database into this MySQL database.
 *
 * Read-only on Supabase. Re-runnable: MySQL tables are emptied first (use it again on switch-over night
 * for the final copy). Rows keep their UUIDs, so links, invoices and courier consignments stay valid.
 *
 *   php artisan zabely:import-supabase --site-url=https://chinastorebdb.com
 */
class ImportSupabase extends Command
{
    protected $signature = 'zabely:import-supabase
        {--site-url= : New site origin; Supabase file URLs become <site-url>/storage/v1/... (e.g. https://chinastorebdb.com)}
        {--supabase-url= : Supabase project URL whose file links are rewritten (default SUPABASE_URL)}
        {--only=* : Import only these tables (users = auth users)}
        {--chunk=500 : Rows per insert}
        {--force : Do not ask before emptying MySQL tables}
        {--order-number-gap=0 : Start new order numbers this many after the highest copied one (switch-over: the old site may still take a few)}';

    protected $description = 'Copy all data (users, catalog, orders, customers, settings…) from Supabase into MySQL';

    public function handle(): int
    {
        $source = DB::connection('supabase');
        $target = DB::connection(); // default (mysql)
        $only = array_filter((array) $this->option('only'));
        $tables = $only ? array_values(array_intersect(array_merge(['users'], SupabaseImportPlan::tables()), $only))
            : array_merge(['users'], SupabaseImportPlan::tables());

        if (! $this->option('force') && ! $this->confirm('This empties '.count($tables).' MySQL tables and copies them from Supabase. Continue?')) {
            return self::FAILURE;
        }

        $converter = new ValueConverter(
            (string) ($this->option('supabase-url') ?: env('SUPABASE_URL', '')),
            $this->option('site-url') ?: null,
        );

        $target->statement('SET FOREIGN_KEY_CHECKS=0');
        try {
            foreach ($tables as $table) {
                $count = $table === 'users'
                    ? $this->importUsers($source, $target, $converter)
                    : $this->importTable($table, $source, $target, $converter);
                $this->line(sprintf('  %-28s %6d rows', $table, $count));
            }
            $this->syncOrderNumberSequence($target);
        } catch (Throwable $e) {
            $this->error('Import stopped: '.$e->getMessage());

            return self::FAILURE;
        } finally {
            $target->statement('SET FOREIGN_KEY_CHECKS=1');
        }

        $this->info('Import finished. Next: php artisan zabely:verify-import');

        return self::SUCCESS;
    }

    /** Writable (non-generated) MySQL columns with their type names. */
    private function targetColumns(string $table): array
    {
        $cols = [];
        foreach (Schema::getColumns($table) as $c) {
            if (! empty($c['generation'])) {
                continue; // generated columns are computed by MySQL
            }
            $cols[$c['name']] = \App\Support\Rest\JsonColumns::type($table, $c['name'], $c['type_name']);
        }

        return $cols;
    }

    private function importTable(string $table, $source, $target, ValueConverter $converter): int
    {
        $columns = array_diff_key($this->targetColumns($table),
            array_flip(\App\Support\Import\SupabaseImportPlan::localOnlyColumns()[$table] ?? []));
        $sourceCols = array_column($source->select(
            "select column_name from information_schema.columns where table_schema = 'public' and table_name = ?", [$table]
        ), 'column_name');
        $missing = array_diff(array_keys($columns), $sourceCols);
        if ($missing) {
            throw new \RuntimeException("$table: columns missing in Supabase: ".implode(', ', $missing));
        }
        $extra = array_diff($sourceCols, array_keys($columns));
        if ($extra) {
            throw new \RuntimeException("$table: Supabase has columns with no MySQL column: ".implode(', ', $extra));
        }

        $target->table($table)->delete();
        $select = implode(', ', array_map(fn ($c) => '"'.$c.'"', array_keys($columns)));
        $orderBy = in_array('id', $sourceCols, true) ? 'id' : $sourceCols[0];
        $count = 0;
        $chunk = max(1, (int) $this->option('chunk'));
        $offset = 0;
        do {
            $rows = $source->select("select $select from public.\"$table\" order by \"$orderBy\" limit $chunk offset $offset");
            $batch = [];
            foreach ($rows as $row) {
                $out = [];
                foreach ($columns as $name => $type) {
                    $out[$name] = $converter->convert($row->{$name}, $type);
                }
                $batch[] = $out;
            }
            if ($batch) {
                $target->table($table)->insert($batch);
            }
            $count += count($batch);
            $offset += $chunk;
        } while (count($rows) === $chunk);

        return $count;
    }

    /** Supabase auth.users → users (same UUIDs, bcrypt hashes kept). */
    private function importUsers($source, $target, ValueConverter $converter): int
    {
        $target->table('users')->delete();
        $rows = $source->select(<<<'SQL'
            select id, email, phone, encrypted_password, email_confirmed_at, phone_confirmed_at,
                   raw_user_meta_data::text as user_metadata, raw_app_meta_data::text as app_metadata,
                   last_sign_in_at, banned_until, created_at, updated_at,
                   coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', raw_user_meta_data->>'display_name') as name
              from auth.users
             where deleted_at is null
             order by created_at
        SQL);
        $batch = [];
        foreach ($rows as $u) {
            $batch[] = [
                'id' => $u->id,
                'name' => $u->name,
                'email' => $u->email !== '' ? $u->email : null,
                'phone' => $u->phone !== '' ? $u->phone : null,
                'password' => $u->encrypted_password !== '' ? $u->encrypted_password : null,
                'email_verified_at' => $converter->convert($u->email_confirmed_at, 'datetime'),
                'phone_verified_at' => $converter->convert($u->phone_confirmed_at, 'datetime'),
                'user_metadata' => $converter->convert($u->user_metadata, 'json'),
                'app_metadata' => $converter->convert($u->app_metadata, 'json'),
                'last_sign_in_at' => $converter->convert($u->last_sign_in_at, 'datetime'),
                'banned_until' => $converter->convert($u->banned_until, 'datetime'),
                'created_at' => $converter->convert($u->created_at, 'datetime') ?? now('UTC')->format('Y-m-d H:i:s.u'),
                'updated_at' => $converter->convert($u->updated_at, 'datetime') ?? now('UTC')->format('Y-m-d H:i:s.u'),
            ];
        }
        foreach (array_chunk($batch, 500) as $part) {
            $target->table('users')->insert($part);
        }

        return count($batch);
    }

    /** New order numbers continue after the highest imported one. */
    private function syncOrderNumberSequence($target): void
    {
        $max = (int) $target->table('orders')->whereRaw("order_number REGEXP '^[0-9]+$'")
            ->max(DB::raw('CAST(order_number AS UNSIGNED)'));
        $gap = max(0, (int) $this->option('order-number-gap'));
        $target->table('sequences')->upsert([['name' => 'order_number', 'value' => $max + $gap]], ['name'], ['value']);
        $this->line('  order_number sequence      continues after '.($max + $gap).($gap ? " (highest copied $max + gap $gap)" : ''));
    }
}
