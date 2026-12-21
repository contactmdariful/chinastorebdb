<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Staff order lock (/functions/v1/order-lock). While one staff member has an order open it is theirs: others see who
 * is working on it and the page is read-only for them. A lock stays live for LIVE seconds after the last heartbeat,
 * so a closed tab or a dropped phone connection frees the order on its own. Managers and admins may take over.
 *  - acquire: take (or keep) the lock; heartbeat is the same call. force=true takes it over (manager/admin only).
 *  - release: give the lock back (only the holder's own).
 *  - list:    live locks, for the orders list.
 */
final class OrderLock extends EdgeFunction
{
    public const LIVE = 90;

    private const BOSS_ROLES = ['admin', 'super_admin', 'manager'];

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        $b = json_decode($request->getContent(), true);
        $b = is_array($b) ? $b : [];
        $user = $request->user();
        $uid = (string) $user->id;
        $action = (string) ($b['action'] ?? '');
        $orderId = (string) ($b['order_id'] ?? '');

        if ($action === 'list') {
            return $this->json(['locks' => $this->live()->map(fn ($l) => ['order_id' => $l->order_id, 'user_id' => $l->user_id, 'user_name' => $l->user_name, 'mine' => $l->user_id === $uid])->values()]);
        }
        if (! preg_match('/^[0-9a-fA-F-]{36}$/', $orderId)) {
            return $this->json(['error' => 'Invalid order'], 400);
        }
        if ($action === 'release') {
            DB::table('order_locks')->where('order_id', $orderId)->where('user_id', $uid)->delete();

            return $this->json(['ok' => true]);
        }
        if ($action !== 'acquire') {
            return $this->json(['error' => 'Invalid action'], 400);
        }

        $force = ! empty($b['force']) && array_intersect($user->access()->roles, self::BOSS_ROLES) !== [];
        $now = now('UTC')->format('Y-m-d H:i:s');
        $name = $this->nameOf($uid, (string) ($user->email ?? 'Staff'));

        return DB::transaction(function () use ($orderId, $uid, $name, $now, $force) {
            $cur = DB::table('order_locks')->where('order_id', $orderId)->lockForUpdate()->first();
            $alive = $cur && $cur->last_seen >= now('UTC')->subSeconds(self::LIVE)->format('Y-m-d H:i:s');
            if ($cur && $alive && $cur->user_id !== $uid && ! $force) {
                return $this->json(['ok' => false, 'holder' => ['user_id' => $cur->user_id, 'user_name' => $cur->user_name, 'since' => $cur->locked_at]]);
            }
            if ($cur && $cur->user_id === $uid && $alive) {
                DB::table('order_locks')->where('order_id', $orderId)->update(['last_seen' => $now]);
            } else {
                DB::table('order_locks')->where('order_id', $orderId)->delete();
                DB::table('order_locks')->insert(['order_id' => $orderId, 'user_id' => $uid, 'user_name' => $name, 'locked_at' => $now, 'last_seen' => $now]);
            }

            return $this->json(['ok' => true, 'holder' => ['user_id' => $uid, 'user_name' => $name, 'since' => $cur && $alive && $cur->user_id === $uid ? $cur->locked_at : $now]]);
        });
    }

    private function live()
    {
        DB::table('order_locks')->where('last_seen', '<', now('UTC')->subMinutes(10)->format('Y-m-d H:i:s'))->delete();

        return DB::table('order_locks')->where('last_seen', '>=', now('UTC')->subSeconds(self::LIVE)->format('Y-m-d H:i:s'))->get();
    }

    private function nameOf(string $uid, string $fallback): string
    {
        $n = DB::table('team_profiles')->where('user_id', $uid)->value('display_name') ?: DB::table('team_profiles')->where('user_id', $uid)->value('full_name');

        return mb_substr((string) ($n ?: $fallback), 0, 120);
    }
}
