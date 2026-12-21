<?php

namespace App\Support\Rest;

use DateTimeImmutable;
use DateTimeZone;

/**
 * MySQL ⇄ JSON conversions so API values look like PostgREST's:
 * numeric → JSON number, boolean → true/false, json → object, timestamptz → "2026-11-23T04:35:47.0618+00:00".
 */
final class Values
{
    public static function out(string $table, string $column, mixed $value): mixed
    {
        if ($value === null) {
            return null;
        }
        $meta = TableMeta::columns($table)[$column] ?? null;
        if (! $meta) {
            return $value;
        }
        if ($meta['type'] === 'tinyint(1)') {
            return (bool) (int) $value;
        }

        return match (JsonColumns::type($table, $column, $meta['type_name'])) {
            'decimal', 'numeric', 'float', 'double' => self::number((string) $value),
            'tinyint', 'smallint', 'int', 'integer', 'bigint', 'mediumint' => (int) $value,
            'json' => is_string($value) ? json_decode($value, true) : $value,
            'datetime', 'timestamp' => self::isoTimestamp((string) $value),
            'date' => substr((string) $value, 0, 10),
            default => $value,
        };
    }

    public static function in(string $table, string $column, mixed $value): mixed
    {
        if ($value === null) {
            return null;
        }
        $meta = TableMeta::columns($table)[$column] ?? null;
        if (! $meta) {
            return $value;
        }
        if ($meta['type'] === 'tinyint(1)') {
            return filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ? 1 : 0;
        }

        return match (JsonColumns::type($table, $column, $meta['type_name'])) {
            // The request body was JSON-decoded, so this is the JSON value itself (a string stays a JSON string).
            'json' => json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION),
            'datetime', 'timestamp' => self::utc((string) $value),
            'date' => substr((string) $value, 0, 10),
            default => is_array($value) ? json_encode($value, JSON_UNESCAPED_UNICODE) : $value,
        };
    }

    /** "3499.00" → 3499, "150.50" → 150.5 (PostgREST returns numeric as a JSON number). */
    public static function number(string $v): int|float
    {
        if (str_contains($v, '.')) {
            $v = rtrim(rtrim($v, '0'), '.');
        }

        return str_contains($v, '.') ? (float) $v : (int) $v;
    }

    public static function isoTimestamp(string $mysql): string
    {
        [$sec, $frac] = array_pad(explode('.', $mysql, 2), 2, '');
        $frac = rtrim($frac, '0');

        return str_replace(' ', 'T', $sec).($frac !== '' ? '.'.$frac : '').'+00:00';
    }

    /** Any ISO / Postgres timestamp text → UTC "Y-m-d H:i:s.u". Plain "Y-m-d H:i:s" is taken as UTC. */
    public static function utc(string $v): string
    {
        $v = trim($v);
        if (preg_match('/([+-]\d{2})$/', $v)) {
            $v .= ':00';
        }

        return (new DateTimeImmutable($v, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
    }
}
