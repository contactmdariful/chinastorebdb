<?php

namespace App\Support\Import;

/**
 * Decides whether a Supabase value (already converted by ValueConverter, exactly as the import wrote it)
 * and the value read back from MySQL are the same data, ignoring only representation differences:
 * decimal scale (3499 vs 3499.00), JSON key order/spacing, boolean 1/true, datetime precision padding.
 * Pure: unit-tested without a database.
 */
final class RowComparator
{
    public function same(mixed $expected, mixed $actual, string $mysqlType): bool
    {
        if ($expected === null || $actual === null) {
            return $expected === null && $actual === null;
        }
        $type = strtolower($mysqlType);

        return match (true) {
            in_array($type, ['decimal', 'numeric', 'float', 'double'], true) => bccomp((string) $expected, (string) $actual, 6) === 0,
            in_array($type, ['tinyint', 'smallint', 'int', 'integer', 'bigint', 'boolean', 'bool'], true) => (int) $expected === (int) $actual,
            $type === 'json' => $this->canonicalJson($expected) === $this->canonicalJson($actual),
            in_array($type, ['datetime', 'timestamp'], true) => $this->micro((string) $expected) === $this->micro((string) $actual),
            default => (string) $expected === (string) $actual,
        };
    }

    private function canonicalJson(mixed $value): string
    {
        $decoded = is_string($value) ? json_decode($value, true) : $value;

        return json_encode($this->sortKeys($decoded), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    }

    private function sortKeys(mixed $v): mixed
    {
        if (! is_array($v)) {
            return is_float($v) && floor($v) === $v ? (int) $v : $v;
        }
        if (! array_is_list($v)) {
            ksort($v, SORT_STRING);
        }

        return array_map(fn ($x) => $this->sortKeys($x), $v);
    }

    /** "2026-11-23 04:35:47.0618" and "2026-11-23 04:35:47.061800" are the same instant. */
    private function micro(string $v): string
    {
        [$sec, $frac] = array_pad(explode('.', $v, 2), 2, '');

        return $sec.'.'.str_pad(substr($frac, 0, 6), 6, '0');
    }
}
