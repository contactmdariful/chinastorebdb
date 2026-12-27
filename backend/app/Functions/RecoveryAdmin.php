<?php

namespace App\Functions;

use App\Support\Recovery\Recovery;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Incomplete-order recovery for the admin (/functions/v1/recovery), staff only; only managers and admins may save.
 *  - get:    the sequence settings (steps, delays, texts, quiet hours, limits).
 *  - save:   change them (manager / admin).
 *  - report: how many incomplete checkouts there were in a period, where they stopped, what was sent, and how many
 *            of those who got a message ordered afterwards (with the money).
 */
final class RecoveryAdmin extends EdgeFunction
{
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
        $boss = array_intersect($request->user()->access()->roles, self::BOSS_ROLES) !== [];

        return match ((string) ($b['action'] ?? '')) {
            'get' => $this->json(['config' => Recovery::config()]),
            'save' => $boss ? $this->save($b) : $this->json(['error' => 'Only a manager or admin can change recovery settings'], 403),
            'report' => $this->json($this->report($b)),
            default => $this->json(['error' => 'Invalid action'], 400),
        };
    }

    private function save(array $b): Response
    {
        try {
            return $this->json(['config' => Recovery::saveConfig(is_array($b['config'] ?? null) ? $b['config'] : [])]);
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 422);
        }
    }

    /** Period in Dhaka days: from / to as YYYY-MM-DD (default: the last 30 days). */
    private function range(array $b): array
    {
        $day = fn (mixed $v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? CarbonImmutable::parse($v, 'Asia/Dhaka') : null;
        $to = ($day($b['to'] ?? null) ?? CarbonImmutable::now('Asia/Dhaka'))->endOfDay();
        $from = ($day($b['from'] ?? null) ?? $to->subDays(29))->startOfDay();
        if ($from > $to) {
            [$from, $to] = [$to->startOfDay(), $from->endOfDay()];
        }
        if ($from->diffInDays($to) > 366) {
            $from = $to->subDays(366)->startOfDay();
        }

        return [$from->utc()->format('Y-m-d H:i:s.u'), $to->utc()->format('Y-m-d H:i:s.u')];
    }

    private function report(array $b): array
    {
        [$from, $to] = $this->range($b);
        $drafts = DB::table('abandoned_checkouts')->whereBetween('created_at', [$from, $to])
            ->get(['id', 'customer_phone', 'customer_name', 'customer_address', 'shipping_zone', 'total', 'recovered', 'created_at', 'updated_at']);

        // Where they stopped: the draft is only saved once a valid phone is typed, so "name" and "address" tell how far they got.
        $stages = ['phone_only' => 0, 'name_only' => 0, 'address_filled' => 0];
        $zones = [];
        foreach ($drafts as $d) {
            $hasName = trim((string) $d->customer_name) !== '';
            $hasAddr = trim((string) $d->customer_address) !== '';
            $stages[$hasAddr ? 'address_filled' : ($hasName ? 'name_only' : 'phone_only')]++;
            $z = (string) ($d->shipping_zone ?: 'unknown');
            $zones[$z] = ($zones[$z] ?? ['count' => 0, 'value' => 0.0]);
            $zones[$z]['count']++;
            $zones[$z]['value'] += (float) $d->total;
        }

        $msgs = DB::table('recovery_messages')->whereBetween('created_at', [$from, $to])->get(['order_id', 'step_key', 'channel', 'phone', 'status', 'detail', 'created_at']);
        $byStep = [];
        foreach ($msgs as $m) {
            $s = &$byStep[$m->step_key];
            $s ??= ['channel' => $m->channel, 'sent' => 0, 'queued' => 0, 'failed' => 0, 'skipped' => 0];
            $k = in_array($m->status, ['sent', 'queued', 'skipped'], true) ? $m->status : 'failed';
            $s[$k]++;
            unset($s);
        }
        // One reason per order: why the sequence stopped for it (ordered, blocked, risky, cooldown ...).
        $skipReasons = [];
        foreach ($msgs as $m) {
            if ($m->status === 'skipped' && ! isset($skipReasons[$m->order_id])) {
                $skipReasons[$m->order_id] = (string) $m->detail;
            }
        }
        $reasons = array_count_values($skipReasons);

        // Came back after a message: the draft was recovered (its customer ordered, or staff confirmed it) and a message had gone to that number in between.
        $sentRows = $msgs->whereIn('status', ['sent', 'queued']);
        $recoveredAll = $drafts->where('recovered', 1);
        $back = ['whatsapp' => ['orders' => 0, 'value' => 0.0], 'sms' => ['orders' => 0, 'value' => 0.0]];
        foreach ($recoveredAll as $d) {
            $m = $sentRows->where('phone', $d->customer_phone)->filter(fn ($x) => $x->created_at >= $d->created_at && $x->created_at <= $d->updated_at)->sortByDesc('created_at')->first();
            if ($m) {
                $back[$m->channel]['orders']++;
                $back[$m->channel]['value'] += (float) $d->total;
            }
        }

        return [
            'from' => $from, 'to' => $to,
            'incomplete' => ['count' => $drafts->count(), 'value' => round((float) $drafts->sum('total'), 2), 'recovered' => $recoveredAll->count(),
                'recovered_value' => round((float) $recoveredAll->sum('total'), 2)],
            'stages' => $stages,
            'zones' => $zones,
            'steps' => $byStep,
            'skip_reasons' => $reasons,
            'came_back' => $back,
        ];
    }
}
