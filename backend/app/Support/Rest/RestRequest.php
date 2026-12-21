<?php

namespace App\Support\Rest;

/**
 * Parses a PostgREST request (the subset supabase-js produces).
 *
 * The raw query string is parsed directly: PHP's $_GET would turn "order_items.status" into
 * "order_items_status" and keep only the last of repeated keys (created_at=gte…&created_at=lte…).
 */
final class RestRequest
{
    /** @var array<string, list<array>> filters per embed path ('' = root) */
    public array $filters = [];

    /** @var array<string, list<array{0:string,1:string,2:?string}>> [column, asc|desc, nullsfirst|nullslast|null] */
    public array $order = [];

    /** @var array<string, int> */
    public array $limit = [];

    /** @var array<string, int> */
    public array $offset = [];

    public string $select = '*';

    public ?string $onConflict = null;

    /** @var list<string>|null */
    public ?array $columns = null;

    private const RESERVED = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'];

    public static function fromQueryString(string $qs): self
    {
        $r = new self;
        foreach ($qs === '' ? [] : explode('&', $qs) as $pair) {
            if ($pair === '') {
                continue;
            }
            [$k, $v] = array_pad(explode('=', $pair, 2), 2, '');
            $r->add(rawurldecode(str_replace('+', ' ', $k)), rawurldecode(str_replace('+', ' ', $v)));
        }

        return $r;
    }

    private function add(string $key, string $value): void
    {
        // Split "path.to.embed.param" → path + param; root params have no dot.
        $path = '';
        $param = $key;
        if (! in_array($key, self::RESERVED, true) && ! in_array($key, ['or', 'and', 'not.or', 'not.and'], true) && str_contains($key, '.')) {
            $notGroup = preg_match('/^(.*)\.(not\.(?:or|and))$/', $key, $m);
            if ($notGroup) {
                [$path, $param] = [$m[1], $m[2]];
            } else {
                $pos = strrpos($key, '.');
                [$path, $param] = [substr($key, 0, $pos), substr($key, $pos + 1)];
            }
        }

        switch ($param) {
            case 'select': $this->select = $value === '' ? '*' : preg_replace('/\s+/', '', $value); break;
            case 'on_conflict': $this->onConflict = $value; break;
            case 'columns': $this->columns = array_map(fn ($c) => trim($c, '" '), explode(',', $value)); break;
            case 'order': $this->order[$path] = self::parseOrder($value); break;
            case 'limit': $this->limit[$path] = max(0, (int) $value); break;
            case 'offset': $this->offset[$path] = max(0, (int) $value); break;
            case 'or': case 'and': case 'not.or': case 'not.and':
                $neg = str_starts_with($param, 'not.');
                $this->filters[$path][] = ['group' => $neg ? substr($param, 4) : $param, 'neg' => $neg,
                    'items' => self::parseGroup(self::unwrap($value))];
                break;
            default:
                $this->filters[$path][] = self::parseCondition($param, $value);
        }
    }

    /** "created_at.desc.nullslast,id.asc" */
    public static function parseOrder(string $v): array
    {
        $out = [];
        foreach (self::splitTop($v) as $part) {
            $bits = explode('.', $part);
            $col = array_shift($bits);
            $dir = in_array('desc', $bits, true) ? 'desc' : 'asc';
            $nulls = in_array('nullsfirst', $bits, true) ? 'nullsfirst' : (in_array('nullslast', $bits, true) ? 'nullslast' : null);
            $out[] = [$col, $dir, $nulls];
        }

        return $out;
    }

    /** column + "op.value" (or "not.op.value") → condition. */
    public static function parseCondition(string $column, string $opValue): array
    {
        $neg = false;
        if (str_starts_with($opValue, 'not.')) {
            $neg = true;
            $opValue = substr($opValue, 4);
        }
        $dot = strpos($opValue, '.');
        if ($dot === false) {
            throw RestError::badRequest("\"failed to parse filter ($opValue)\"", 'PGRST100');
        }
        $op = substr($opValue, 0, $dot);
        $raw = substr($opValue, $dot + 1);
        if (! in_array($op, ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'cs', 'cd', 'match', 'imatch'], true)) {
            throw RestError::badRequest("\"failed to parse filter ($op.$raw)\"", 'PGRST100');
        }
        $value = match ($op) {
            'in' => array_map([self::class, 'unquote'], self::splitTop(self::unwrap($raw))),
            'like', 'ilike' => str_replace('*', '%', self::unquote($raw)),
            default => self::unquote($raw),
        };

        return ['column' => $column, 'op' => $op, 'value' => $value, 'neg' => $neg];
    }

    /** Items of "a.eq.1,b.ilike.*x*,and(c.eq.2,d.is.null)". */
    public static function parseGroup(string $body): array
    {
        $items = [];
        foreach (self::splitTop($body) as $part) {
            if (preg_match('/^(not\.)?(and|or)\((.*)\)$/s', $part, $m)) {
                $items[] = ['group' => $m[2], 'neg' => $m[1] !== '', 'items' => self::parseGroup($m[3])];

                continue;
            }
            $dot = strpos($part, '.');
            if ($dot === false) {
                throw RestError::badRequest("\"failed to parse logic tree ($body)\"", 'PGRST100');
            }
            $items[] = self::parseCondition(substr($part, 0, $dot), substr($part, $dot + 1));
        }

        return $items;
    }

    /** Split on commas that are not inside parentheses or double quotes. */
    public static function splitTop(string $s): array
    {
        $out = [];
        $depth = 0;
        $quoted = false;
        $buf = '';
        $len = strlen($s);
        for ($i = 0; $i < $len; $i++) {
            $c = $s[$i];
            if ($c === '\\' && $quoted && $i + 1 < $len) {
                $buf .= $c.$s[++$i];

                continue;
            }
            if ($c === '"') {
                $quoted = ! $quoted;
            } elseif (! $quoted && $c === '(') {
                $depth++;
            } elseif (! $quoted && $c === ')') {
                $depth--;
            } elseif (! $quoted && $depth === 0 && $c === ',') {
                $out[] = $buf;
                $buf = '';

                continue;
            }
            $buf .= $c;
        }
        if ($buf !== '' || $out !== []) {
            $out[] = $buf;
        }

        return $out;
    }

    private static function unwrap(string $v): string
    {
        $v = trim($v);

        return (str_starts_with($v, '(') && str_ends_with($v, ')')) ? substr($v, 1, -1) : $v;
    }

    public static function unquote(string $v): string
    {
        if (strlen($v) >= 2 && $v[0] === '"' && $v[strlen($v) - 1] === '"') {
            return stripcslashes(substr($v, 1, -1));
        }

        return $v;
    }

    // ---------------- select ----------------

    /** select string → tree: ['columns' => [[out, col]...] | '*' markers, 'embeds' => [...]] */
    public static function parseSelect(string $select): array
    {
        $node = ['star' => false, 'columns' => [], 'embeds' => []];
        foreach (self::splitTop($select) as $item) {
            if ($item === '') {
                continue;
            }
            if ($item === '*') {
                $node['star'] = true;

                continue;
            }
            if (str_ends_with($item, ')') && ($p = strpos($item, '(')) !== false) {
                $head = substr($item, 0, $p);
                $inner = substr($item, $p + 1, -1);
                $alias = null;
                if (str_contains($head, ':')) {
                    [$alias, $head] = explode(':', $head, 2);
                }
                $parts = explode('!', $head);
                $name = array_shift($parts);
                $innerJoin = in_array('inner', $parts, true);
                $hint = array_values(array_filter($parts, fn ($x) => ! in_array($x, ['inner', 'left'], true)))[0] ?? null;
                if (str_starts_with($name, '...')) {
                    throw RestError::badRequest('Spread embedding is not supported', 'PGRST100');
                }
                $child = self::parseSelect($inner === '' ? '*' : $inner);
                $node['embeds'][] = $child + ['name' => $name, 'alias' => $alias, 'inner' => $innerJoin, 'hint' => $hint];

                continue;
            }
            $alias = null;
            if (str_contains($item, ':')) {
                [$alias, $item] = explode(':', $item, 2);
            }
            $col = explode('::', $item)[0]; // casts are ignored
            if (str_contains($col, '->')) {
                // JSON path: col->a->b (JSON value) or col->a->>b (text). Named after the last key, like PostgREST.
                $bits = preg_split('/(->>?)/', $col, -1, PREG_SPLIT_DELIM_CAPTURE);
                $base = array_shift($bits);
                $path = [];
                for ($k = 0; $k + 1 < count($bits); $k += 2) {
                    $path[] = [$bits[$k], self::unquote($bits[$k + 1])];
                }
                $textOps = array_keys(array_filter($path, fn ($x) => $x[0] === '->>'));
                if ($base === '' || $path === [] || in_array('', array_column($path, 1), true) || ($textOps !== [] && $textOps !== [count($path) - 1])) {
                    throw RestError::badRequest('Invalid JSON path in select: '.$col, 'PGRST100');
                }
                $node['columns'][] = [$alias ?? end($path)[1], $base, $path];

                continue;
            }
            $node['columns'][] = [$alias ?? $col, $col];
        }

        return $node;
    }
}
