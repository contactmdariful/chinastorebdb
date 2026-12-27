<?php

namespace App\Support\Orders;

use App\Functions\CustomerLookup;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Risk advice for staff on an order: green / yellow / red, the reasons, and what to do ("take an advance",
 * "confirm by call"). It looks only at what we already know: the customer's earlier orders, the cached courier
 * record, blocks, repeat orders and the order itself. It never changes an order and customers never see it.
 * Thresholds are the "risk_rules" setting (Settings → Risk rules).
 */
final class OrderRisk
{
    private const SETTING = 'risk_rules';

    private const DEFAULTS = ['enabled' => true, 'failed_red' => 2, 'success_red_pct' => 50, 'courier_red_below' => 45, 'courier_yellow_below' => 70,
        'duplicate_hours' => 24, 'big_first_order' => 5000, 'short_address' => 12];

    public static function config(): array
    {
        $saved = json_decode((string) DB::table('site_settings')->where('key', self::SETTING)->value('value'), true);
        $saved = is_array($saved) ? $saved : [];
        $n = fn (string $k, int $lo, int $hi) => max($lo, min($hi, (int) ($saved[$k] ?? self::DEFAULTS[$k])));

        return ['enabled' => ($saved['enabled'] ?? true) !== false, 'failed_red' => $n('failed_red', 1, 20), 'success_red_pct' => $n('success_red_pct', 0, 100),
            'courier_red_below' => $n('courier_red_below', 0, 100), 'courier_yellow_below' => $n('courier_yellow_below', 0, 100),
            'duplicate_hours' => $n('duplicate_hours', 1, 168), 'big_first_order' => $n('big_first_order', 0, 10_000_000), 'short_address' => $n('short_address', 0, 100)];
    }

    public static function saveConfig(array $in): array
    {
        $cur = self::config();
        $n = fn (string $k, int $lo, int $hi) => is_numeric($in[$k] ?? null) ? max($lo, min($hi, (int) $in[$k])) : $cur[$k];
        $value = ['enabled' => array_key_exists('enabled', $in) ? $in['enabled'] === true : $cur['enabled'], 'failed_red' => $n('failed_red', 1, 20),
            'success_red_pct' => $n('success_red_pct', 0, 100), 'courier_red_below' => $n('courier_red_below', 0, 100), 'courier_yellow_below' => $n('courier_yellow_below', 0, 100),
            'duplicate_hours' => $n('duplicate_hours', 1, 168), 'big_first_order' => $n('big_first_order', 0, 10_000_000), 'short_address' => $n('short_address', 0, 100)];
        if ($value['courier_yellow_below'] < $value['courier_red_below']) {
            throw new \InvalidArgumentException('"Check" courier score must not be lower than the "risky" courier score');
        }
        $json = json_encode($value);
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        if (! DB::table('site_settings')->where('key', self::SETTING)->update(['value' => $json, 'updated_at' => $now])
            && ! DB::table('site_settings')->where('key', self::SETTING)->exists()) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => self::SETTING, 'value' => $json, 'updated_at' => $now]);
        }

        return self::config();
    }

    /**
     * Advice for orders, keyed by order id.
     *
     * @param  list<string>  $ids
     * @return array<string, array{level: string, reasons: list<string>, advice: string}>
     */
    public static function forOrders(array $ids): array
    {
        $cfg = self::config();
        $ids = array_values(array_unique(array_filter($ids, fn ($i) => is_string($i) && Str::isUuid($i))));
        if (! $cfg['enabled'] || $ids === []) {
            return [];
        }
        $orders = DB::table('orders')->whereIn('id', array_slice($ids, 0, 100))
            ->get(['id', 'customer_phone', 'customer_address', 'status', 'total', 'created_at'])->all();
        $keys = array_values(array_unique(array_filter(array_map(fn ($o) => CustomerLookup::key((string) $o->customer_phone), $orders))));
        $counts = $keys ? CustomerLookup::counts($keys) : [];
        $courier = $keys ? DB::table('fraud_check_cache')->whereIn('phone', array_map(fn ($k) => '880'.$k, $keys))
            ->where('expires_at', '>', now('UTC')->format('Y-m-d H:i:s.u'))->where('is_fallback', 0)->whereNotNull('rating')->pluck('rating', 'phone')->all() : [];
        $blocked = $keys ? array_flip(array_map(fn ($v) => CustomerLookup::key((string) $v), array_merge(
            DB::table('blocked_entries')->where('type', 'phone')->pluck('value')->all(),
            DB::table('customers')->where('is_blocked', 1)->pluck('phone')->all()))) : [];
        // Orders of the same numbers in the repeat-order window (finished orders, delivered or not, do not count as a repeat).
        $since = collect($orders)->min('created_at');
        $recent = [];
        if ($keys && $since) {
            $from = \Carbon\CarbonImmutable::parse($since, 'UTC')->subHours($cfg['duplicate_hours'])->format('Y-m-d H:i:s');
            $variants = [];
            foreach ($keys as $k) {
                array_push($variants, ...CustomerLookup::variants($k));
            }
            foreach (array_chunk($variants, 300) as $chunk) {
                foreach (DB::table('orders')->whereIn('customer_phone', $chunk)->where('is_deleted', 0)->whereNotIn('status', ['abandoned', 'cancelled', 'returned', 'delivered', 'partial_delivered'])
                    ->where('created_at', '>=', $from)->get(['id', 'customer_phone', 'created_at']) as $r) {
                    $recent[CustomerLookup::key((string) $r->customer_phone)][] = [$r->id, $r->created_at];
                }
            }
        }

        $out = [];
        foreach ($orders as $o) {
            $key = CustomerLookup::key((string) $o->customer_phone);
            $c = $counts[$key] ?? ['orders' => 0, 'delivered' => 0, 'failed' => 0];
            // The counts include this order: take it out.
            $self = in_array($o->status, ['cancelled', 'returned'], true) ? 'failed' : (in_array($o->status, ['delivered', 'partial_delivered'], true) ? 'delivered' : null);
            $before = ['orders' => max(0, $c['orders'] - ($o->status === 'abandoned' ? 0 : 1)), 'delivered' => max(0, $c['delivered'] - ($self === 'delivered' ? 1 : 0)),
                'failed' => max(0, $c['failed'] - ($self === 'failed' ? 1 : 0))];
            $red = [];
            $yellow = [];
            $green = [];
            if ($key !== null && isset($blocked[$key])) {
                $red[] = 'Blocked customer';
            }
            if ($before['failed'] >= $cfg['failed_red']) {
                $red[] = "{$before['failed']} earlier orders were cancelled or returned";
            } elseif ($before['failed'] > 0) {
                $yellow[] = "{$before['failed']} earlier order was cancelled or returned";
            }
            $finished = $before['delivered'] + $before['failed'];
            if ($finished >= 2 && $before['failed'] < $cfg['failed_red'] && round($before['delivered'] * 100 / $finished) < $cfg['success_red_pct']) {
                $red[] = 'Only '.round($before['delivered'] * 100 / $finished).'% of earlier orders were delivered';
            }
            $rating = $key !== null && isset($courier['880'.$key]) ? (float) $courier['880'.$key] : null;
            if ($rating !== null && $rating < $cfg['courier_red_below']) {
                $red[] = 'Courier record is poor ('.round($rating).'%)';
            } elseif ($rating !== null && $rating < $cfg['courier_yellow_below']) {
                $yellow[] = 'Courier record is average ('.round($rating).'%)';
            }
            $others = array_filter($recent[$key] ?? [], fn ($r) => $r[0] !== $o->id && abs(strtotime($r[1].' UTC') - strtotime($o->created_at.' UTC')) <= $cfg['duplicate_hours'] * 3600);
            if ($others) {
                $yellow[] = 'Another order from this number within '.$cfg['duplicate_hours'].' hours';
            }
            if ($before['orders'] === 0 && $cfg['big_first_order'] > 0 && (float) $o->total >= $cfg['big_first_order']) {
                $yellow[] = 'Big first order (৳'.number_format((float) $o->total).')';
            }
            if ($cfg['short_address'] > 0 && mb_strlen(preg_replace('/\s+/u', '', (string) $o->customer_address)) < $cfg['short_address'] && $o->status !== 'abandoned') {
                $yellow[] = 'Very short address';
            }
            if ($before['delivered'] > 0 && $before['failed'] === 0) {
                $green[] = "Delivered before ({$before['delivered']})";
            }
            $level = $red ? 'red' : ($yellow ? 'yellow' : 'green');
            $out[$o->id] = ['level' => $level, 'reasons' => array_values([...$red, ...$yellow, ...$green]),
                'advice' => $level === 'red' ? 'Take an advance payment, or confirm by call before shipping' : ($level === 'yellow' ? 'Confirm by call before shipping' : '')];
        }

        return $out;
    }
}
