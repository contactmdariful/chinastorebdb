<?php

namespace App\Functions;

use App\Support\Courier\CourierHistory;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/customer-lookup (staff only): is this a returning customer? Worked out from the orders
 * themselves (customers.total_orders is not kept up to date, and phones are saved as 01… or 8801…).
 *  - lookup {phone, exclude_id?}: latest name / address / zone, order counts and recent orders (create order, order page).
 *  - history {phones: [...]}: order counts per phone, for the badges in the order list.
 *  - stats: for every phone with orders, counts, money spent (delivered orders) and the last order: the Customers list.
 */
final class CustomerLookup extends EdgeFunction
{
    private const DONE = ['delivered', 'partial_delivered'];

    private const FAILED = ['cancelled', 'returned'];

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($deny = $this->denyUnlessStaff($request)) {
            return $deny;
        }
        try {
            $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $b = is_array($b) ? $b : [];

            return match ($b['action'] ?? null) {
                'lookup' => $this->lookup((string) ($b['phone'] ?? ''), is_string($b['exclude_id'] ?? null) ? $b['exclude_id'] : null),
                'history' => $this->history(is_array($b['phones'] ?? null) ? $b['phones'] : []),
                'stats' => $this->stats(),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\JsonException) {
            return $this->json(['error' => 'Invalid request'], 400);
        } catch (\Throwable $e) {
            Log::error('CUSTOMER_LOOKUP_E01', ['m' => $e->getMessage()]);

            return $this->json(['error' => 'Something went wrong'], 500);
        }
    }

    /** 01XXXXXXXXX / 8801XXXXXXXXX / +880… → the 10 digits after the 0 (1XXXXXXXXX), or null. */
    public static function key(mixed $phone): ?string
    {
        if (! is_string($phone)) {
            return null;
        }
        $d = preg_replace('/\D/', '', strtr($phone, ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']));

        return preg_match('/(?:880|0)?(1[3-9]\d{8})$/', $d, $m) && strlen($d) <= 13 ? $m[1] : null;
    }

    /** Every way the same number is saved. */
    public static function variants(string $key): array
    {
        return ['0'.$key, '880'.$key, '+880'.$key];
    }

    /** Counts of the real orders (not deleted, not incomplete) per phone key. */
    public static function counts(array $keys): array
    {
        $all = [];
        foreach ($keys as $k) {
            array_push($all, ...self::variants($k));
        }
        $out = [];
        foreach (array_chunk($all, 300) as $chunk) {
            $rows = DB::table('orders')->whereIn('customer_phone', $chunk)->where('is_deleted', 0)->where('status', '!=', 'abandoned')
                ->groupBy('customer_phone', 'status')->selectRaw('customer_phone, status, count(*) n, max(created_at) last')->get();
            foreach ($rows as $r) {
                $k = self::key($r->customer_phone);
                $o = &$out[$k];
                $o ??= ['orders' => 0, 'delivered' => 0, 'failed' => 0, 'last_order_at' => null];
                $o['orders'] += (int) $r->n;
                $o['delivered'] += in_array($r->status, self::DONE, true) ? (int) $r->n : 0;
                $o['failed'] += in_array($r->status, self::FAILED, true) ? (int) $r->n : 0;
                $o['last_order_at'] = max((string) $o['last_order_at'], (string) $r->last) ?: null;
                unset($o);
            }
        }

        return $out;
    }

    private function stats(): Response
    {
        $out = [];
        $rows = DB::table('orders')->where('is_deleted', 0)->where('status', '!=', 'abandoned')->groupBy('customer_phone', 'status')
            ->selectRaw('customer_phone, status, count(*) n, sum(total) amount, max(created_at) last')->get();
        foreach ($rows as $r) {
            $k = self::key($r->customer_phone);
            if (! $k) {
                continue;
            }
            $o = &$out[$k];
            $o ??= ['orders' => 0, 'delivered' => 0, 'failed' => 0, 'spent' => 0.0, 'last_order_at' => null];
            $o['orders'] += (int) $r->n;
            if (in_array($r->status, self::DONE, true)) {
                $o['delivered'] += (int) $r->n;
                $o['spent'] += (float) $r->amount;
            }
            $o['failed'] += in_array($r->status, self::FAILED, true) ? (int) $r->n : 0;
            $o['last_order_at'] = max((string) $o['last_order_at'], (string) $r->last) ?: null;
            unset($o);
        }

        return $this->json(['stats' => $out ?: new \stdClass]);
    }

    private function history(array $phones): Response
    {
        $keys = array_values(array_unique(array_filter(array_map([self::class, 'key'], array_slice($phones, 0, 200)))));

        return $this->json(['history' => $keys === [] ? new \stdClass : (self::counts($keys) ?: new \stdClass)]);
    }

    private function lookup(string $phone, ?string $excludeId): Response
    {
        $key = self::key($phone);
        if (! $key) {
            return $this->json(['error' => 'Enter a valid Bangladesh mobile number'], 400);
        }
        $base = DB::table('orders')->whereIn('customer_phone', self::variants($key))->where('is_deleted', 0);
        // The details from the newest real order, else the newest incomplete one, else the saved customer.
        $latest = (clone $base)->where('status', '!=', 'abandoned')->when($excludeId, fn ($q) => $q->where('id', '!=', $excludeId))
            ->orderByDesc('created_at')->first(['customer_name', 'customer_address', 'shipping_zone'])
            ?? (clone $base)->when($excludeId, fn ($q) => $q->where('id', '!=', $excludeId))->orderByDesc('created_at')->first(['customer_name', 'customer_address', 'shipping_zone']);
        $customer = DB::table('customers')->whereIn('phone', self::variants($key))->where('is_deleted', 0)->orderByDesc('created_at')
            ->first(['name', 'address', 'is_blocked', 'block_reason']);
        $recent = (clone $base)->where('status', '!=', 'abandoned')->when($excludeId, fn ($q) => $q->where('id', '!=', $excludeId))
            ->orderByDesc('created_at')->limit(10)->get(['id', 'order_number', 'status', 'total', 'created_at']);
        $counts = self::counts([$key])[$key] ?? ['orders' => 0, 'delivered' => 0, 'failed' => 0, 'last_order_at' => null];
        if ($excludeId) {
            // the order being viewed is not an "earlier" order: take it out of the counts too
            $self = DB::table('orders')->where('id', $excludeId)->first(['status', 'customer_phone', 'is_deleted']);
            if ($self && ! (int) $self->is_deleted && $self->status !== 'abandoned' && self::key($self->customer_phone) === $key) {
                $counts['orders']--;
                $counts['delivered'] -= in_array($self->status, self::DONE, true) ? 1 : 0;
                $counts['failed'] -= in_array($self->status, self::FAILED, true) ? 1 : 0;
            }
        }
        $cached = DB::table('fraud_check_cache')->where('phone', CourierHistory::normalizePhone($key))->first(['rating', 'total_deliveries']);

        return $this->json([
            'found' => (bool) ($latest || $customer),
            'name' => $latest->customer_name ?? $customer->name ?? null,
            'address' => ($latest->customer_address ?? null) ?: ($customer->address ?? null),
            'shipping_zone' => $latest->shipping_zone ?? null,
            'blocked' => (bool) ($customer->is_blocked ?? false),
            'block_reason' => $customer->block_reason ?? null,
            'courier_rating' => $cached && $cached->rating !== null ? (float) $cached->rating : null,
            'counts' => $counts,
            'recent' => $recent,
        ]);
    }
}
