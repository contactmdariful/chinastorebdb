<?php

namespace App\Support\Rest;

use Illuminate\Support\Facades\Schema;

/**
 * Column types, primary keys and foreign keys of the MySQL schema.
 *
 * PHP forgets static values after every request, and on the shared host each schema lookup (information_schema) costs
 * a few hundred milliseconds, so a REST read paid that again on every call. In production the answers are kept in
 * bootstrap/cache/table-meta.php: one file per release (each deploy has its own folder and migrates before going live).
 */
final class TableMeta
{
    private static ?bool $loaded = null;

    private static bool $dirty = false;

    private static array $columns = [];

    private static array $pk = [];

    private static array $fks = [];

    private static ?array $allFks = null;

    /** @return array<string, array{type:string, type_name:string, nullable:bool, generated:bool, default:mixed}> in table order */
    public static function columns(string $table): array
    {
        self::load();
        if (! isset(self::$columns[$table])) {
            $cols = [];
            foreach (Schema::getColumns($table) as $c) {
                $cols[$c['name']] = ['type' => strtolower($c['type']), 'type_name' => strtolower($c['type_name']),
                    'nullable' => (bool) $c['nullable'], 'generated' => ! empty($c['generation']), 'default' => $c['default']];
            }
            self::$columns[$table] = $cols;
            if ($cols !== []) { // never keep "no such table"
                self::remember();
            }
        }

        return self::$columns[$table];
    }

    public static function has(string $table, string $column): bool
    {
        return isset(self::columns($table)[$column]);
    }

    /** @return list<string> */
    public static function primaryKey(string $table): array
    {
        self::load();
        if (! isset(self::$pk[$table])) {
            self::$pk[$table] = ['id'];
            foreach (Schema::getIndexes($table) as $i) {
                if ($i['primary']) {
                    self::$pk[$table] = $i['columns'];
                }
            }
            self::remember();
        }

        return self::$pk[$table];
    }

    /** Foreign keys declared on $table: list of [column, foreign_table, foreign_column, name]. */
    public static function foreignKeys(string $table): array
    {
        self::load();
        if (! isset(self::$fks[$table])) {
            self::$fks[$table] = array_map(fn ($f) => [
                'column' => $f['columns'][0], 'table' => $f['foreign_table'], 'foreign' => $f['foreign_columns'][0], 'name' => $f['name'],
            ], array_filter(Schema::getForeignKeys($table), fn ($f) => count($f['columns']) === 1));
            self::remember();
        }

        return self::$fks[$table];
    }

    /** Plain literal column defaults (not expressions like CURRENT_TIMESTAMP), as PHP values. */
    public static function literalDefaults(string $table): array
    {
        $out = [];
        foreach (self::columns($table) as $name => $m) {
            $d = $m['default'];
            if ($d === null || $m['generated'] || str_contains((string) $d, '(') || stripos((string) $d, 'current_timestamp') !== false) {
                continue;
            }
            $d = trim((string) $d);
            if (strlen($d) >= 2 && $d[0] === "'" && $d[strlen($d) - 1] === "'") {
                $d = str_replace("''", "'", substr($d, 1, -1));
            }
            $out[$name] = $d;
        }

        return $out;
    }

    public static function isBoolean(string $table, string $column): bool
    {
        return (self::columns($table)[$column]['type'] ?? '') === 'tinyint(1)';
    }

    public static function flush(): void
    {
        self::$columns = self::$pk = self::$fks = [];
        self::$allFks = null;
        self::$loaded = null;
        self::$dirty = false;
    }

    private static function persistent(): bool
    {
        return app()->environment('production') && ! app()->runningUnitTests();
    }

    private static function file(): string
    {
        return app()->bootstrapPath('cache/table-meta.php');
    }

    private static function load(): void
    {
        if (self::$loaded !== null) {
            return;
        }
        self::$loaded = true;
        if (! self::persistent() || ! is_file(self::file())) {
            return;
        }
        $saved = @include self::file();
        if (is_array($saved)) {
            self::$columns += $saved['columns'] ?? [];
            self::$pk += $saved['pk'] ?? [];
            self::$fks += $saved['fks'] ?? [];
        }
    }

    /** A new answer: save the file once, at the end of this request. */
    private static function remember(): void
    {
        if (self::$dirty || ! self::persistent()) {
            return;
        }
        self::$dirty = true;
        app()->terminating(function () {
            self::$dirty = false;
            try {
                $file = self::file();
                $saved = is_file($file) ? (@include $file) : [];
                $saved = is_array($saved) ? $saved : [];
                $data = ['columns' => array_filter(self::$columns + ($saved['columns'] ?? [])), 'pk' => self::$pk + ($saved['pk'] ?? []),
                    'fks' => self::$fks + ($saved['fks'] ?? [])];
                $tmp = $file.'.'.getmypid().'.tmp';
                if (file_put_contents($tmp, '<?php return '.var_export($data, true).';'.PHP_EOL, LOCK_EX) !== false) {
                    rename($tmp, $file);
                    if (function_exists('opcache_invalidate')) {
                        @opcache_invalidate($file, true);
                    }
                }
            } catch (\Throwable) {
                // only a speed-up: the next request asks the database again
            }
        });
    }
}
