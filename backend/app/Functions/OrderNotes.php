<?php

namespace App\Functions;

use App\Support\Rest\Hooks\OrderTriggers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * The order team's tools (/functions/v1/order-notes), staff only.
 *  - list:    the notes of one order, newest first (pinned ones are flagged).
 *  - add:     write a note (kind call / customer / internal); the first one stops the new-order call timer.
 *  - pin:     pin or unpin a note: pinned notes stay at the top of the order page and show in the orders list.
 *  - pinned:  pinned notes of orders that are still open, for the orders list.
 *  - team:    staff that an order can be assigned to.
 *  - assign:  give orders to a staff member (managers and admins: anyone; staff: only themselves), or take it back
 *             (user_id null). mode=round_robin spreads the unassigned orders over user_ids (managers and admins).
 */
final class OrderNotes extends EdgeFunction
{
    private const BOSS_ROLES = ['admin', 'super_admin', 'manager'];

    public const KINDS = ['call', 'customer', 'internal'];

    public const MAX_LENGTH = 1000;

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
        $boss = array_intersect($user->access()->roles, self::BOSS_ROLES) !== [];

        return match ((string) ($b['action'] ?? '')) {
            'list' => $this->list($b),
            'add' => $this->add($b, $uid, 'Staff'),
            'pin' => $this->pin($b),
            'pinned' => $this->pinned(),
            'team' => $this->json(['team' => $this->team()]),
            'assign' => $this->assign($b, $uid, $boss),
            default => $this->json(['error' => 'Invalid action'], 400),
        };
    }

    private function orderId(array $b): ?string
    {
        $id = (string) ($b['order_id'] ?? '');

        return preg_match('/^[0-9a-fA-F-]{36}$/', $id) ? $id : null;
    }

    private function list(array $b): Response
    {
        if (! ($id = $this->orderId($b))) {
            return $this->json(['error' => 'Invalid order'], 400);
        }

        return $this->json(['notes' => DB::table('order_notes')->where('order_id', $id)->orderByDesc('created_at')->limit(300)
            ->get(['id', 'user_id', 'user_name', 'kind', 'body', 'pinned', 'created_at'])
            ->map(fn ($n) => ['pinned' => (bool) $n->pinned] + (array) $n)->values()]);
    }

    private function add(array $b, string $uid, string $fallbackName): Response
    {
        if (! ($id = $this->orderId($b))) {
            return $this->json(['error' => 'Invalid order'], 400);
        }
        $body = trim((string) ($b['body'] ?? ''));
        $kind = in_array($b['kind'] ?? 'internal', self::KINDS, true) ? (string) ($b['kind'] ?? 'internal') : 'internal';
        if ($body === '' || mb_strlen($body) > self::MAX_LENGTH) {
            return $this->json(['error' => 'Write a note (1 to '.self::MAX_LENGTH.' characters)'], 422);
        }
        if (! DB::table('orders')->where('id', $id)->exists()) {
            return $this->json(['error' => 'Order not found'], 404);
        }
        $name = $this->nameOf($uid, $fallbackName);
        $note = ['id' => (string) Str::uuid(), 'order_id' => $id, 'user_id' => $uid, 'user_name' => $name, 'kind' => $kind, 'body' => $body,
            'pinned' => ! empty($b['pinned']), 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')];
        DB::transaction(function () use ($note, $id, $uid, $name, $body, $kind) {
            DB::table('order_notes')->insert($note);
            DB::table('orders')->where('id', $id)->whereNull('first_contact_at')->update(['first_contact_at' => now('UTC')->format('Y-m-d H:i:s')]);
            OrderTriggers::event($id, 'note_added', 'note', null, mb_substr($body, 0, 200), 'staff', $uid, ['kind' => $kind, 'user_name' => $name]);
        });

        return $this->json(['note' => ['pinned' => (bool) $note['pinned']] + $note]);
    }

    private function pin(array $b): Response
    {
        $nid = (string) ($b['id'] ?? '');
        if (! preg_match('/^[0-9a-fA-F-]{36}$/', $nid)) {
            return $this->json(['error' => 'Invalid note'], 400);
        }
        $n = DB::table('order_notes')->where('id', $nid)->update(['pinned' => ! empty($b['pinned'])]);

        return $n ? $this->json(['ok' => true]) : $this->json(['error' => 'Note not found'], 404);
    }

    private function pinned(): Response
    {
        $rows = DB::table('order_notes as n')->join('orders as o', 'o.id', '=', 'n.order_id')
            ->where('n.pinned', true)->where('o.is_deleted', false)->whereNotIn('o.status', ['delivered', 'cancelled', 'returned'])
            ->orderByDesc('n.created_at')->limit(300)->get(['n.order_id', 'n.body', 'n.user_name', 'n.created_at']);

        return $this->json(['pinned' => $rows]);
    }

    /** Staff an order can go to: active members with a staff role (names only, never emails). */
    private function team(): array
    {
        $roles = DB::table('user_roles')->whereIn('role', self::STAFF_ROLES)->get(['user_id', 'role'])->groupBy('user_id');
        $out = [];
        foreach ($roles as $userId => $rs) {
            $p = DB::table('team_profiles')->where('user_id', $userId)->first(['display_name', 'full_name', 'is_active']);
            if ($p && isset($p->is_active) && ! $p->is_active) {
                continue;
            }
            $name = $p ? ($p->display_name ?: ($p->full_name ?? null)) : null;
            $out[] = ['user_id' => (string) $userId, 'name' => (string) ($name ?: 'Staff'), 'role' => (string) $rs->first()->role];
        }
        usort($out, fn ($a, $c) => strcasecmp($a['name'], $c['name']));

        return $out;
    }

    private function assign(array $b, string $uid, bool $boss): Response
    {
        $ids = array_values(array_unique(array_filter(array_map('strval', (array) ($b['order_ids'] ?? [])), fn ($i) => preg_match('/^[0-9a-fA-F-]{36}$/', $i))));
        if ($ids === [] || count($ids) > 500) {
            return $this->json(['error' => 'Choose 1 to 500 orders'], 400);
        }
        $team = collect($this->team())->keyBy('user_id');
        $now = now('UTC')->format('Y-m-d H:i:s');

        if (($b['mode'] ?? '') === 'round_robin') {
            if (! $boss) {
                return $this->json(['error' => 'Only a manager or admin can share orders out'], 403);
            }
            $users = array_values(array_filter(array_map('strval', (array) ($b['user_ids'] ?? [])), fn ($u) => $team->has($u)));
            if ($users === []) {
                return $this->json(['error' => 'Choose at least one staff member'], 422);
            }
            $orders = DB::table('orders')->whereIn('id', $ids)->whereNull('assigned_to')->where('is_deleted', false)->orderBy('created_at')->pluck('id')->all();
            foreach ($orders as $i => $oid) {
                $this->give($oid, $users[$i % count($users)], $team, $now, $uid);
            }

            return $this->json(['assigned' => count($orders)]);
        }

        $target = $b['user_id'] ?? null;
        $target = is_string($target) && $target !== '' ? $target : null;
        if ($target !== null && ! $team->has($target)) {
            return $this->json(['error' => 'Unknown staff member'], 422);
        }
        if (! $boss) {
            // Staff may take an order for themselves or give back one that is theirs.
            if ($target !== null && $target !== $uid) {
                return $this->json(['error' => 'Only a manager or admin can assign orders to someone else'], 403);
            }
            // Giving back works only on their own orders; taking works only on orders nobody has.
            $ids = $target === null
                ? DB::table('orders')->whereIn('id', $ids)->where('assigned_to', $uid)->pluck('id')->all()
                : DB::table('orders')->whereIn('id', $ids)->where(fn ($q) => $q->whereNull('assigned_to')->orWhere('assigned_to', $uid))->pluck('id')->all();
        }
        foreach ($ids as $oid) {
            $this->give($oid, $target, $team, $now, $uid);
        }

        return $this->json(['assigned' => count($ids)]);
    }

    private function give(string $orderId, ?string $to, $team, string $now, string $actor): void
    {
        $old = DB::table('orders')->where('id', $orderId)->value('assigned_name');
        $name = $to === null ? null : (string) $team[$to]['name'];
        DB::table('orders')->where('id', $orderId)->update(['assigned_to' => $to, 'assigned_name' => $name, 'assigned_at' => $to === null ? null : $now]);
        OrderTriggers::event($orderId, 'assigned', 'assigned_to', $old, $name, 'staff', $actor);
    }

    private function nameOf(string $uid, string $fallback): string
    {
        $p = DB::table('team_profiles')->where('user_id', $uid)->first(['display_name', 'full_name']);
        $n = $p ? ($p->display_name ?: ($p->full_name ?? null)) : null;

        return mb_substr((string) ($n ?: $fallback), 0, 120);
    }
}
