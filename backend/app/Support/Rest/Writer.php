<?php

namespace App\Support\Rest;

use App\Support\Db\Rows;
use App\Support\Rest\Hooks\WriteHooks;
use Illuminate\Support\Facades\DB;

/**
 * INSERT / UPSERT / UPDATE / DELETE for the data API, inside one transaction, with the policy checks
 * and the table hooks that replace the Supabase triggers. Returns affected primary keys.
 */
final class Writer
{
    public function __construct(private readonly Policy $policy, private readonly RestRequest $req, private readonly QueryRunner $runner) {}

    /** @return list<mixed> primary keys of inserted/updated rows */
    public function insert(string $table, array $rows, ?string $resolution): array
    {
        $pk = TableMeta::primaryKey($table);
        $conflict = $this->req->onConflict ? array_map('trim', explode(',', $this->req->onConflict)) : $pk;
        $ids = [];
        foreach ($rows as $input) {
            $row = $this->prepare($table, $input, true);
            if ($resolution !== null) {
                $existing = $this->findConflict($table, $conflict, $row);
                if ($existing !== null) {
                    if ($resolution === 'ignore') {
                        continue;
                    }
                    if (! $this->policy->canModify($table)) {
                        throw RestError::rls($table, $this->policy->signedIn());
                    }
                    $changes = array_diff_key($row, array_flip($conflict));
                    $ids[] = $this->updateOne($table, $existing, $changes);

                    continue;
                }
            }
            $row = $this->withDefaults($table, $row);
            // Supabase evaluates WITH CHECK on the row after column defaults are applied.
            $this->policy->assertInsert($table, $row + TableMeta::literalDefaults($table));
            try {
                WriteHooks::beforeInsert($table, $row);
            } catch (Hooks\SkipRow) {
                continue; // a BEFORE trigger returned NULL: the row is silently not inserted
            }
            DB::table($table)->insert($row);
            $id = count($pk) === 1 ? $row[$pk[0]] : array_map(fn ($c) => $row[$c], $pk);
            WriteHooks::afterInsert($table, $row);
            $ids[] = $id;
        }
        WriteHooks::afterWrite($table);

        return $ids;
    }

    /** PATCH with filters. @return list<mixed> */
    public function update(string $table, array $input): array
    {
        $this->requireFilters();
        $changes = $this->prepare($table, $input, false);
        if (! $this->policy->canModify($table)) {
            return [];
        }
        $ids = [];
        foreach ($this->matchingRows($table) as $old) {
            $ids[] = $this->updateOne($table, $old, $changes);
        }
        WriteHooks::afterWrite($table);

        return $ids;
    }

    /** DELETE with filters. @return list<array> deleted rows (for return=representation) */
    public function delete(string $table): array
    {
        $this->requireFilters();
        if (! $this->policy->canModify($table)) {
            return [];
        }
        if ($this->policy->deleteForbidden($table)) {
            throw new RestError(403, '42501', 'Orders are not deleted; move them to Trash instead');
        }
        $pk = TableMeta::primaryKey($table);
        $rows = $this->matchingRows($table);
        foreach ($rows as $old) {
            WriteHooks::beforeDelete($table, $old);
            $q = DB::table($table);
            foreach ($pk as $c) {
                $q->where($c, $old[$c]);
            }
            $q->delete();
        }
        WriteHooks::afterWrite($table);

        return $rows;
    }

    private function updateOne(string $table, array $old, array $changes): mixed
    {
        return Rows::updateOne($table, $old, $changes);
    }

    /** Rows matched by the request filters that the caller may see (locked for the write). */
    private function matchingRows(string $table): array
    {
        $q = DB::table("$table as t0");
        $this->policy->scopeRead($table, $q, 't0');
        $this->runner->applyFilters($q, $table, 't0', $this->req->filters[''] ?? []);

        return $q->select('t0.*')->lockForUpdate()->get()->map(fn ($r) => (array) $r)->all();
    }

    private function requireFilters(): void
    {
        if (empty($this->req->filters[''])) {
            throw new RestError(400, '21000', 'UPDATE and DELETE requires a WHERE clause');
        }
    }

    /** Validate keys, keep only `columns` if given, convert JSON values to MySQL values. */
    private function prepare(string $table, array $input, bool $insert): array
    {
        if ($this->req->columns !== null) {
            $input = array_intersect_key($input, array_flip($this->req->columns));
        }
        $cols = TableMeta::columns($table);
        $row = [];
        foreach ($input as $k => $v) {
            if (! isset($cols[$k]) || $cols[$k]['generated']) {
                throw new RestError(400, 'PGRST204', "Could not find the '$k' column of '$table' in the schema cache");
            }
            $row[$k] = Values::in($table, $k, $v);
        }

        return $row;
    }

    private function withDefaults(string $table, array $row): array
    {
        return Rows::withDefaults($table, $row);
    }

    private function findConflict(string $table, array $conflict, array $row): ?array
    {
        $q = DB::table($table);
        foreach ($conflict as $c) {
            if (! array_key_exists($c, $row)) {
                return null;
            }
            $q->where($c, $row[$c]);
        }
        $found = $q->lockForUpdate()->first();

        return $found ? (array) $found : null;
    }
}
