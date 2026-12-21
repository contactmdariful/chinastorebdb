<?php

namespace App\Support\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Port of Supabase get_admin_auth_context() / has_any_role():
 *  - roles = user_roles rows of the user;
 *  - super_admin → every key in permissions;
 *  - otherwise (role_permissions of the user's roles ∪ user_permissions grants) − user_permissions revokes;
 *  - "staff" = has any role at all.
 */
final class AccessContext
{
    /**
     * @param  list<string>  $roles
     * @param  list<string>  $permissions
     */
    public function __construct(public readonly array $roles, public readonly array $permissions) {}

    public static function for(User $user): self
    {
        $roles = DB::table('user_roles')->where('user_id', $user->id)->pluck('role')->map(fn ($r) => (string) $r)->values()->all();

        if (in_array('super_admin', $roles, true)) {
            $perms = DB::table('permissions')->pluck('key')->all();
        } else {
            $fromRoles = $roles === [] ? collect() : DB::table('role_permissions')
                ->whereIn('role', $roles)->whereNotNull('permission_key')->pluck('permission_key');
            $overrides = DB::table('user_permissions')->where('user_id', $user->id)
                ->get(['override_type', 'permission_key', 'permission']);
            $key = fn ($o) => $o->permission_key ?? $o->permission;
            $grants = $overrides->where('override_type', 'grant')->map($key)->filter();
            $revokes = $overrides->where('override_type', 'revoke')->map($key)->filter()->all();
            $perms = $fromRoles->merge($grants)->unique()->reject(fn ($p) => in_array($p, $revokes, true))->values()->all();
        }
        sort($perms);

        return new self($roles, array_values($perms));
    }

    public function isStaff(): bool
    {
        return $this->roles !== [];
    }

    public function isSuperAdmin(): bool
    {
        return in_array('super_admin', $this->roles, true);
    }

    public function hasRole(string ...$roles): bool
    {
        return array_intersect($roles, $this->roles) !== [];
    }

    public function can(string $permission): bool
    {
        return $this->isSuperAdmin() || in_array($permission, $this->permissions, true);
    }

    /** Same JSON shape the admin app already reads from get_admin_auth_context. */
    public function toArray(): array
    {
        return ['roles' => $this->roles, 'permissions' => $this->permissions];
    }
}
