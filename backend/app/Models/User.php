<?php

namespace App\Models;

use App\Support\Auth\AccessContext;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

/**
 * Admin/staff and customer login accounts (imported from Supabase auth.users with the same UUIDs).
 */
class User extends Authenticatable
{
    use HasFactory, HasUuids, Notifiable;

    protected $fillable = ['name', 'email', 'phone', 'password', 'user_metadata', 'app_metadata'];

    protected $hidden = ['password', 'remember_token'];

    private ?AccessContext $access = null;

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'phone_verified_at' => 'datetime',
            'last_sign_in_at' => 'datetime',
            'banned_until' => 'datetime',
            'user_metadata' => 'array',
            'app_metadata' => 'array',
        ];
    }

    /** Roles + effective permissions, computed once per request. */
    public function access(): AccessContext
    {
        return $this->access ??= AccessContext::for($this);
    }

    public function isBanned(): bool
    {
        return $this->banned_until !== null && $this->banned_until->isFuture();
    }
}
