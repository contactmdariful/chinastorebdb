<?php

namespace App\Support\Db;

use App\Support\Rest\Defaults;
use App\Support\Rest\Hooks\SkipRow;
use App\Support\Rest\Hooks\WriteHooks;
use App\Support\Rest\TableMeta;
use App\Support\Rest\Values;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Server-side ("service role") writes: same column defaults and the same trigger replacements
 * (WriteHooks) as writes through /rest/v1, but no row-level policy. Used by the ported Edge
 * Functions and Postgres functions. Values are given the way PostgREST would receive them
 * (bool, array/JSON, numbers) and converted with Values::in.
 */
final class Rows
{
    /** INSERT one row. Returns the stored row (with id/defaults), or null when a BEFORE hook skipped it. */
    public static function insert(string $table, array $input): ?array
    {
        $row = self::withDefaults($table, self::convert($table, $input));
        try {
            WriteHooks::beforeInsert($table, $row);
        } catch (SkipRow) {
            WriteHooks::afterWrite($table);

            return null;
        }
        DB::table($table)->insert($row);
        WriteHooks::afterInsert($table, $row);
        WriteHooks::afterWrite($table);

        return $row;
    }

    /**
     * UPDATE every row matching $where (column => value, or a callback that adds conditions to the query).
     * Rows are locked first; hooks run per row. Returns the rows matched — like PostgREST's
     * return=representation, not MySQL's "changed rows", which leaves out rows already holding the values.
     *
     * @return list<array> the matched rows after the update
     */
    public static function update(string $table, array|callable $where, array $input): array
    {
        $changes = self::convert($table, $input);
        $q = DB::table($table);
        if (is_callable($where)) {
            $where($q);
        } else {
            foreach ($where as $c => $v) {
                $v === null ? $q->whereNull($c) : $q->where($c, $v);
            }
        }
        $rows = $q->lockForUpdate()->get()->map(fn ($r) => (array) $r)->all();
        $after = [];
        foreach ($rows as $old) {
            $c = $changes;
            self::updateOne($table, $old, $c);
            $after[] = array_merge($old, $c);
        }
        WriteHooks::afterWrite($table);

        return $after;
    }

    /** A stored row as /rest/v1 would return it (JSON numbers, booleans, ISO timestamps, decoded JSON). */
    public static function json(string $table, array|object $row): array
    {
        $out = [];
        foreach ((array) $row as $col => $v) {
            $out[$col] = Values::out($table, $col, $v);
        }

        return $out;
    }

    /** One row: updated_at like the Postgres trigger, then hooks around the UPDATE. */
    public static function updateOne(string $table, array $old, array $changes): mixed
    {
        $pk = TableMeta::primaryKey($table);
        if (TableMeta::has($table, 'updated_at') && ! array_key_exists('updated_at', $changes)) {
            $changes['updated_at'] = now('UTC')->format('Y-m-d H:i:s.u');
        }
        WriteHooks::beforeUpdate($table, $old, $changes);
        if ($changes !== []) {
            $q = DB::table($table);
            foreach ($pk as $c) {
                $q->where($c, $old[$c]);
            }
            $q->update($changes);
        }
        WriteHooks::afterUpdate($table, $old, $changes);

        return count($pk) === 1 ? ($changes[$pk[0]] ?? $old[$pk[0]]) : array_map(fn ($c) => $changes[$c] ?? $old[$c], $pk);
    }

    /** Postgres column defaults that MySQL cannot express (uuid ids, JSON literals, now()-based). */
    public static function withDefaults(string $table, array $row): array
    {
        $pk = TableMeta::primaryKey($table);
        // UUID ids: CHAR(36) on MySQL / MariaDB ≤ 10.6, native UUID type on MariaDB ≥ 10.7.
        $idType = TableMeta::columns($table)['id']['type'] ?? '';
        if ($pk === ['id'] && ! isset($row['id']) && (str_starts_with($idType, 'char(36)') || $idType === 'uuid')) {
            $row['id'] = (string) Str::uuid();
        }
        foreach (Defaults::for($table) as $col => $make) {
            if (! array_key_exists($col, $row)) {
                $row[$col] = $make();
            }
        }

        return $row;
    }

    private static function convert(string $table, array $input): array
    {
        $cols = TableMeta::columns($table);
        $row = [];
        foreach ($input as $k => $v) {
            if (! isset($cols[$k]) || $cols[$k]['generated']) {
                throw new \InvalidArgumentException("Unknown column $table.$k");
            }
            $row[$k] = Values::in($table, $k, $v);
        }

        return $row;
    }
}
