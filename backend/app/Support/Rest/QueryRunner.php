<?php

namespace App\Support\Rest;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Executes a parsed PostgREST read on MySQL, applying the caller's policy at every level.
 * Embeds are loaded with one query per relation (no N+1), per-parent limits use ROW_NUMBER().
 */
final class QueryRunner
{
    private int $aliasSeq = 0;

    public function __construct(private readonly Policy $policy, private readonly RestRequest $req) {}

    /**
     * @return array{rows: list<array>, total: ?int}
     */
    public function read(string $table, array $select, bool $withCount, ?array $onlyIds = null): array
    {
        $alias = 't0';
        $q = DB::table("$table as $alias");
        $this->policy->scopeRead($table, $q, $alias);
        if ($onlyIds !== null) {
            $this->wherePk($q, $table, $alias, $onlyIds);
        } else {
            $this->applyFilters($q, $table, $alias, $this->req->filters[''] ?? []);
        }
        $this->applyInnerEmbeds($q, $table, $alias, $select, '');

        $total = $withCount ? (clone $q)->count() : null;
        $this->applyOrder($q, $table, $alias, $this->req->order[''] ?? []);
        $pk = TableMeta::primaryKey($table);
        if ($onlyIds !== null && empty($this->req->order['']) && count($pk) === 1 && $onlyIds !== []) {
            // Rows written by this request come back in write order, like PostgREST.
            $q->orderByRaw("FIELD($alias.`{$pk[0]}`, ".implode(',', array_fill(0, count($onlyIds), '?')).')', $onlyIds);
        }
        if ($onlyIds === null && isset($this->req->limit[''])) {
            $q->limit($this->req->limit['']);
        }
        if ($onlyIds === null && isset($this->req->offset[''])) {
            $q->offset($this->req->offset['']);
            if (! isset($this->req->limit[''])) {
                $q->limit(PHP_INT_MAX);
            }
        }
        $rows = $q->select("$alias.*")->get()->map(fn ($r) => (array) $r)->all();

        return ['rows' => $this->shape($table, $select, $rows, ''), 'total' => $total];
    }

    // ---------------------------------------------------------------- relations

    /** Resolve an embed under $parent to [kind, parentCol, childTable, childCol]. */
    public function relation(string $parent, array $embed): array
    {
        $child = $embed['name'];
        $hint = $embed['hint'];
        // PostgREST also embeds by the foreign-key column: order_items?select=products:product_id(...)
        if (! isset(Policy::rules()[$child])) {
            $byColumn = array_values(array_filter(TableMeta::foreignKeys($parent), fn ($f) => $f['column'] === $child));
            if (count($byColumn) === 1) {
                [$hint, $child] = [$child, $byColumn[0]['table']];
            }
        }
        if (! isset(Policy::rules()[$child])) {
            throw new RestError(400, 'PGRST200', "Could not find a relationship between '$parent' and '$child' in the schema cache");
        }
        $m2o = array_filter(TableMeta::foreignKeys($parent), fn ($f) => $f['table'] === $child);
        $o2m = array_filter(TableMeta::foreignKeys($child), fn ($f) => $f['table'] === $parent);
        if ($hint) {
            $match = fn ($f) => $f['column'] === $hint || $f['name'] === $hint;
            $m2o = array_filter($m2o, $match);
            $o2m = array_filter($o2m, $match);
        }
        $candidates = array_merge(
            array_map(fn ($f) => ['many_to_one', $f['column'], $child, $f['foreign']], array_values($m2o)),
            array_map(fn ($f) => ['one_to_many', $f['foreign'], $child, $f['column']], array_values($o2m)),
        );
        if (count($candidates) === 0) {
            throw new RestError(400, 'PGRST200', "Could not find a relationship between '$parent' and '$child' in the schema cache");
        }
        if (count($candidates) > 1) {
            throw new RestError(300, 'PGRST201', "Could not embed because more than one relationship was found for '$parent' and '$child'");
        }

        return $candidates[0];
    }

    private function embedKey(array $embed): string
    {
        return $embed['alias'] ?? $embed['name'];
    }

    /** Filters/order/limit for an embed may be addressed by alias or by table name. */
    private function pathOf(string $parentPath, array $embed): array
    {
        $byAlias = ltrim($parentPath.'.'.$this->embedKey($embed), '.');
        $byName = ltrim($parentPath.'.'.$embed['name'], '.');

        return [$byAlias, $byName];
    }

    private function forPath(array $map, array $paths): mixed
    {
        foreach ($paths as $p) {
            if (array_key_exists($p, $map)) {
                return $map[$p];
            }
        }

        return null;
    }

    /** !inner embeds keep only parents that have a visible, matching related row. */
    private function applyInnerEmbeds(Builder $q, string $table, string $alias, array $node, string $path): void
    {
        foreach ($node['embeds'] as $embed) {
            if (! $embed['inner']) {
                continue;
            }
            [$kind, $parentCol, $child, $childCol] = $this->relation($table, $embed);
            $paths = $this->pathOf($path, $embed);
            $sub = 't'.(++$this->aliasSeq);
            $q->whereExists(function (Builder $e) use ($child, $sub, $childCol, $alias, $parentCol, $paths, $embed) {
                $e->from("$child as $sub")->whereColumn("$sub.$childCol", "$alias.$parentCol");
                $this->policy->scopeRead($child, $e, $sub);
                $this->applyFilters($e, $child, $sub, $this->forPath($this->req->filters, $paths) ?? []);
                $this->applyInnerEmbeds($e, $child, $sub, $embed, $paths[0]);
            });
        }
    }

    // ---------------------------------------------------------------- shaping + embeds

    /** Project rows to the selected columns and attach embeds. */
    private function shape(string $table, array $node, array $rows, string $path): array
    {
        if ($rows === []) {
            return [];
        }
        $hidden = $this->policy->hidden($table);
        $columns = [];
        if ($node['star']) {
            foreach (TableMeta::columns($table) as $c => $m) {
                if (! $m['generated'] && ! in_array($c, $hidden, true)) {
                    $columns[] = [$c, $c];
                }
            }
        }
        foreach ($node['columns'] as $c) {
            $this->assertColumn($table, $c[1]);
            $columns[] = $c;
        }

        $embedded = [];
        foreach ($node['embeds'] as $embed) {
            $embedded[$this->embedKey($embed)] = $this->loadEmbed($table, $embed, $rows, $path);
        }

        $out = [];
        foreach ($rows as $i => $row) {
            $o = [];
            foreach ($columns as $c) {
                [$name, $col] = $c;
                $value = Values::out($table, $col, $row[$col] ?? null);
                $o[$name] = isset($c[2]) ? self::jsonPath($value, $c[2]) : $value;
            }
            foreach ($embedded as $key => $values) {
                $o[$key] = $values[$i];
            }
            $out[] = $o;
        }

        return $out;
    }

    /** col->a->>b on a decoded JSON value: -> keeps JSON, ->> gives text (objects/arrays as JSON text). */
    private static function jsonPath(mixed $value, array $path): mixed
    {
        foreach ($path as [$op, $key]) {
            if (is_string($value) && $value !== '' && in_array($value[0], ['{', '['], true)) {
                $value = json_decode($value, true); // a JSON column read as text
            }
            if (! is_array($value)) {
                return null;
            }
            $k = array_is_list($value) && preg_match('/^-?\d+$/', $key) ? ((int) $key < 0 ? count($value) + (int) $key : (int) $key) : $key;
            if (! array_key_exists($k, $value)) {
                return null;
            }
            $value = $value[$k];
            if ($op === '->>') {
                return match (true) {
                    $value === null => null,
                    is_bool($value) => $value ? 'true' : 'false',
                    is_array($value) => json_encode($value === [] ? new \stdClass : $value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    default => (string) $value,
                };
            }
        }

        return $value;
    }

    /** @return array<int, mixed> embed value per parent row index */
    private function loadEmbed(string $parent, array $embed, array $parentRows, string $parentPath): array
    {
        [$kind, $parentCol, $child, $childCol] = $this->relation($parent, $embed);
        $paths = $this->pathOf($parentPath, $embed);
        $keys = array_values(array_unique(array_filter(array_column($parentRows, $parentCol), fn ($v) => $v !== null)));

        $children = [];
        if ($keys !== []) {
            $alias = 'e'.(++$this->aliasSeq);
            $q = DB::table("$child as $alias")->whereIn("$alias.$childCol", $keys);
            $this->policy->scopeRead($child, $q, $alias);
            $this->applyFilters($q, $child, $alias, $this->forPath($this->req->filters, $paths) ?? []);
            $this->applyInnerEmbeds($q, $child, $alias, $embed, $paths[0]);
            $order = $this->forPath($this->req->order, $paths) ?? [];
            $limit = $this->forPath($this->req->limit, $paths);
            $offset = $this->forPath($this->req->offset, $paths) ?? 0;

            if ($kind === 'one_to_many' && ($limit !== null || $offset > 0)) {
                // per-parent window: ROW_NUMBER() OVER (PARTITION BY fk ORDER BY …)
                $orderSql = $this->orderSql($child, $alias, $order) ?: "$alias.".TableMeta::primaryKey($child)[0];
                $q->select("$alias.*")->selectRaw("ROW_NUMBER() OVER (PARTITION BY $alias.$childCol ORDER BY $orderSql) as __rn");
                $outer = DB::query()->fromSub($q, 'w')->where('__rn', '>', $offset);
                if ($limit !== null) {
                    $outer->where('__rn', '<=', $offset + $limit);
                }
                $rows = $outer->orderBy('__rn')->get();
            } else {
                $this->applyOrder($q, $child, $alias, $order);
                $rows = $q->select("$alias.*")->get();
            }
            $childRows = $rows->map(fn ($r) => (array) $r)->all();
            $shaped = $this->shape($child, $embed, $childRows, $paths[0]);
            foreach ($childRows as $i => $r) {
                $children[(string) $r[$childCol]][] = $shaped[$i];
            }
        }

        $result = [];
        foreach ($parentRows as $i => $row) {
            $list = $children[(string) ($row[$parentCol] ?? '')] ?? [];
            $result[$i] = $kind === 'many_to_one' ? ($list[0] ?? null) : $list;
        }

        return $result;
    }

    // ---------------------------------------------------------------- filters / order

    public function assertColumn(string $table, string $col): void
    {
        if (! TableMeta::has($table, $col) || in_array($col, $this->policy->hidden($table), true)) {
            if (in_array($col, $this->policy->hidden($table), true)) {
                throw RestError::permission($table, $this->policy->signedIn());
            }
            throw new RestError(400, '42703', "column $table.$col does not exist");
        }
    }

    public function applyFilters(Builder $q, string $table, string $alias, array $filters): void
    {
        foreach ($filters as $f) {
            $this->applyOne($q, $table, $alias, $f, 'and');
        }
    }

    private function applyOne(Builder $q, string $table, string $alias, array $f, string $boolean): void
    {
        if (isset($f['group'])) {
            // Laravel supports "and not" / "or not" booleans for nested groups (whereNot / orWhereNot).
            $q->where(function (Builder $g) use ($table, $alias, $f) {
                foreach ($f['items'] as $item) {
                    $this->applyOne($g, $table, $alias, $item, $f['group']);
                }
            }, null, null, ($boolean === 'or' ? 'or' : 'and').($f['neg'] ? ' not' : ''));

            return;
        }
        $bool = $boolean === 'or' ? 'or' : 'and';
        $not = $f['neg'];
        $v = $f['value'];
        if (str_contains($f['column'], '->')) {
            // JSON path filter (value->>key, value->a->>b): compared as text, like PostgREST's ->>
            [$base, $path] = self::jsonFilterPath($f['column']);
            $this->assertColumn($table, $base);
            $x = "JSON_EXTRACT($alias.$base, '$path')";
            $col = "(CASE WHEN $x IS NULL OR JSON_TYPE($x) = 'NULL' THEN NULL ELSE JSON_UNQUOTE($x) END)";
            $conv = fn ($y) => $y;
        } else {
            $this->assertColumn($table, $f['column']);
            $col = "$alias.{$f['column']}";
            $conv = fn ($x) => $this->filterValue($table, $f['column'], $x);
        }

        switch ($f['op']) {
            case 'eq': case 'neq': case 'gt': case 'gte': case 'lt': case 'lte':
                $sym = ['eq' => '=', 'neq' => '<>', 'gt' => '>', 'gte' => '>=', 'lt' => '<', 'lte' => '<='][$f['op']];
                $q->whereRaw(($not ? 'NOT ' : '')."($col $sym ?)", [$conv($v)], $bool);
                break;
            case 'like':
                $q->whereRaw(($not ? 'NOT ' : '')."($col LIKE BINARY ?)", [$v], $bool);
                break;
            case 'ilike':
                $q->whereRaw(($not ? 'NOT ' : '')."(LOWER($col) LIKE LOWER(?))", [$v], $bool);
                break;
            case 'is':
                $lv = strtolower((string) $v);
                $sql = match ($lv) {
                    'null' => "$col IS NULL", 'true' => "$col = 1", 'false' => "$col = 0", 'unknown' => "$col IS NULL",
                    default => throw RestError::badRequest("\"failed to parse filter (is.$v)\"", 'PGRST100'),
                };
                $q->whereRaw(($not ? 'NOT ' : '')."($sql)", [], $bool);
                break;
            case 'in':
                $vals = array_map($conv, (array) $v);
                if ($vals === []) {
                    $q->whereRaw($not ? '1 = 1' : '1 = 0', [], $bool);
                } else {
                    $q->whereRaw(($not ? 'NOT ' : '')."($col IN (".implode(',', array_fill(0, count($vals), '?')).'))', $vals, $bool);
                }
                break;
            case 'cs':
                $json = str_starts_with((string) $v, '{') && ! str_contains((string) $v, ':')
                    ? json_encode(array_map([RestRequest::class, 'unquote'], RestRequest::splitTop(substr($v, 1, -1))))
                    : (string) $v;
                $q->whereRaw(($not ? 'NOT ' : '')."JSON_CONTAINS($col, ?)", [$json], $bool);
                break;
            case 'cd':
                $q->whereRaw(($not ? 'NOT ' : '')."JSON_CONTAINS(?, $col)", [(string) $v], $bool);
                break;
            default:
                throw RestError::badRequest("\"operator {$f['op']} is not supported\"", 'PGRST100');
        }
    }

    /** "value->a->>b" → ["value", '$."a"."b"']; keys are plain names or array indexes. */
    private static function jsonFilterPath(string $column): array
    {
        $bits = preg_split('/->>?/', $column);
        $base = array_shift($bits);
        $path = '$';
        foreach ($bits as $k) {
            $k = RestRequest::unquote($k);
            if (preg_match('/^\d+$/', $k)) {
                $path .= "[$k]";
            } elseif (preg_match('/^[A-Za-z0-9_ -]+$/', $k)) {
                $path .= '."'.$k.'"';
            } else {
                throw RestError::badRequest('Invalid JSON path in filter: '.$column, 'PGRST100');
            }
        }
        if ($base === '' || $bits === []) {
            throw RestError::badRequest('Invalid JSON path in filter: '.$column, 'PGRST100');
        }

        return [$base, $path];
    }

    private function filterValue(string $table, string $col, mixed $v): mixed
    {
        if ($v === null) {
            return null;
        }
        if (TableMeta::isBoolean($table, $col)) {
            return in_array(strtolower((string) $v), ['true', 't', '1', 'yes', 'on'], true) ? 1 : 0;
        }
        $type = TableMeta::columns($table)[$col]['type_name'] ?? '';
        if (in_array($type, ['datetime', 'timestamp'], true) && $v !== '') {
            try {
                return Values::utc((string) $v);
            } catch (\Throwable) {
                throw new RestError(400, '22007', "invalid input syntax for type timestamp with time zone: \"$v\"");
            }
        }

        return $v;
    }

    private function orderSql(string $table, string $alias, array $order): string
    {
        $parts = [];
        foreach ($order as [$col, $dir, $nulls]) {
            $this->assertColumn($table, $col);
            $c = "$alias.`$col`";
            // Postgres default: NULLS LAST for ASC, NULLS FIRST for DESC.
            $nullsFirst = $nulls === 'nullsfirst' || ($nulls === null && $dir === 'desc');
            $parts[] = "($c IS NULL) ".($nullsFirst ? 'DESC' : 'ASC');
            $parts[] = "$c ".strtoupper($dir);
        }

        return implode(', ', $parts);
    }

    private function applyOrder(Builder $q, string $table, string $alias, array $order): void
    {
        $sql = $this->orderSql($table, $alias, $order);
        if ($sql !== '') {
            $q->orderByRaw($sql);
        }
    }

    private function wherePk(Builder $q, string $table, string $alias, array $ids): void
    {
        $pk = TableMeta::primaryKey($table);
        if (count($pk) === 1) {
            $ids === [] ? $q->whereRaw('1 = 0') : $q->whereIn("$alias.{$pk[0]}", $ids);

            return;
        }
        $q->where(function (Builder $w) use ($ids, $pk, $alias) {
            foreach ($ids as $id) {
                $w->orWhere(fn ($x) => collect($pk)->each(fn ($c, $i) => $x->where("$alias.$c", $id[$i])));
            }
            if ($ids === []) {
                $w->whereRaw('1 = 0');
            }
        });
    }
}
