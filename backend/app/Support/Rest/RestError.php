<?php

namespace App\Support\Rest;

use RuntimeException;

/** An error answered in PostgREST's JSON shape: {code, message, details, hint}. */
class RestError extends RuntimeException
{
    public function __construct(public readonly int $status, public readonly string $pgCode, string $message,
        public readonly ?string $details = null, public readonly ?string $hint = null)
    {
        parent::__construct($message);
    }

    public function body(): array
    {
        return ['code' => $this->pgCode, 'details' => $this->details, 'hint' => $this->hint, 'message' => $this->getMessage()];
    }

    public static function permission(string $table, bool $signedIn): self
    {
        return new self($signedIn ? 403 : 401, '42501', "permission denied for table $table");
    }

    public static function rls(string $table, bool $signedIn): self
    {
        return new self($signedIn ? 403 : 401, '42501', "new row violates row-level security policy for table \"$table\"");
    }

    public static function badRequest(string $message, string $code = 'PGRST100', ?string $details = null): self
    {
        return new self(400, $code, $message, $details);
    }
}
