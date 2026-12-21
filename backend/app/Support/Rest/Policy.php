<?php

namespace App\Support\Rest;

use App\Support\Auth\AccessContext;
use Illuminate\Database\Query\Builder;

/** Applies policies.php (the translated Supabase RLS rules) for one caller. */
final class Policy
{
    private static ?array $rules = null;

    public function __construct(private readonly ?AccessContext $access) {}

    public static function rules(): array
    {
        return self::$rules ??= require __DIR__.'/policies.php';
    }

    public function signedIn(): bool
    {
        return $this->access !== null;
    }

    private function rule(string $table): array
    {
        $r = self::rules()[$table] ?? null;
        if ($r === null) {
            throw new RestError(404, '42P01', "relation \"public.$table\" does not exist");
        }

        return $r;
    }

    private function meets(string $level): bool
    {
        return match ($level) {
            'public' => true,
            'staff' => $this->access?->isStaff() ?? false,
            'admin' => $this->access?->hasRole('super_admin', 'admin') ?? false,
            default => false,
        };
    }

    /** @return list<string> */
    public function hidden(string $table): array
    {
        return $this->rule($table)['hidden'] ?? [];
    }

    /** Restrict a read query to the rows this caller may see (RLS USING). */
    public function scopeRead(string $table, Builder $q, string $alias): void
    {
        $r = $this->rule($table);
        if ($this->meets($r['read'])) {
            return;
        }
        if (isset($r['public_read_where'])) {
            foreach ($r['public_read_where'] as [$col, $op, $val]) {
                $op === 'in' ? $q->whereIn("$alias.$col", $val) : $q->where("$alias.$col", $op, $val);
            }

            return;
        }
        $q->whereRaw('1 = 0'); // RLS: no visible rows (Supabase answers an empty list, not an error)
    }

    /** UPDATE / DELETE: callers without write access affect no rows (RLS), like Supabase. */
    public function canModify(string $table): bool
    {
        return $this->meets($this->rule($table)['write']);
    }

    /** Tables whose rows are never deleted over the API (orders: soft delete only). */
    public function deleteForbidden(string $table): bool
    {
        return ! empty($this->rule($table)['no_delete']);
    }

    /** INSERT: staff writers, or a public insert that passes the table's WITH CHECK. Throws 42501 otherwise. */
    public function assertInsert(string $table, array $row): void
    {
        $r = $this->rule($table);
        if ($this->meets($r['write'])) {
            return;
        }
        $check = $r['public_insert'] ?? null;
        if ($check === null || (! empty($r['anon_only_insert']) && $this->signedIn()) || ! $this->passes($check, $row)) {
            throw RestError::rls($table, $this->signedIn());
        }
    }

    private function passes(array $check, array $row): bool
    {
        foreach ($check as $col => $rules) {
            $v = $row[$col] ?? null;
            if (! empty($rules['required']) && ($v === null || $v === '')) {
                return false;
            }
            if (isset($rules['trim_length'])) {
                $len = $v === null ? -1 : mb_strlen(trim((string) $v));
                if ($len < $rules['trim_length'][0] || $len > $rules['trim_length'][1]) {
                    return false;
                }
            }
            if (isset($rules['length'])) {
                $len = $v === null ? -1 : mb_strlen((string) $v);
                if ($len < $rules['length'][0] || $len > $rules['length'][1]) {
                    return false;
                }
            }
            if (isset($rules['between']) && ($v === null || $v < $rules['between'][0] || $v > $rules['between'][1])) {
                return false;
            }
            if (! empty($rules['email']) && ! preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/i', (string) $v)) {
                return false;
            }
            if (isset($rules['max_length']) && mb_strlen((string) $v) > $rules['max_length']) {
                return false;
            }
        }

        return true;
    }
}
