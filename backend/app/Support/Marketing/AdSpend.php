<?php

namespace App\Support\Marketing;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Meta ad spend, read with a read-only (ads_read) token, saved per ad per day in ad_spend_daily so the admin can see
 * cost per delivered order and real ROAS next to the orders each ad brought. Never changes anything in the ad account.
 */
final class AdSpend
{
    public const GRAPH = 'https://graph.facebook.com/v26.0';

    public static function get(string $key): ?string
    {
        $v = DB::table('ad_report_settings')->where('key', $key)->value('value');

        return is_string($v) && $v !== '' ? $v : null;
    }

    public static function put(string $key, ?string $value): void
    {
        DB::table('ad_report_settings')->updateOrInsert(['key' => $key], ['value' => $value, 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);
    }

    public static function token(): ?string
    {
        $enc = self::get('token_enc');
        if (! $enc) {
            return null;
        }
        try {
            return Crypt::decryptString($enc);
        } catch (\Throwable) {
            return null;
        }
    }

    public static function account(): ?string
    {
        $a = self::get('account_id');

        return $a && preg_match('/^\d{5,25}$/', $a) ? $a : null;
    }

    /** Reads the ad account's name and currency: proves the token and account id work. */
    public static function test(): array
    {
        [$token, $acct] = [self::token(), self::account()];
        if (! $token || ! $acct) {
            return ['ok' => false, 'error' => 'Save the token and the ad account ID first'];
        }
        $r = Http::timeout(20)->withToken($token)->get(self::GRAPH."/act_$acct", ['fields' => 'name,currency,account_status']);
        if (! $r->successful()) {
            return ['ok' => false, 'error' => self::metaError($r->json())];
        }
        self::put('account_name', mb_substr((string) $r->json('name'), 0, 120));
        self::put('currency', mb_substr((string) $r->json('currency'), 0, 3));

        return ['ok' => true, 'name' => $r->json('name'), 'currency' => $r->json('currency')];
    }

    /** Replaces the saved spend of the last `$days` days (account time) with what Meta reports now. */
    public static function sync(int $days = 3): array
    {
        [$token, $acct] = [self::token(), self::account()];
        if (! $token || ! $acct) {
            return ['ok' => false, 'error' => 'Not set up'];
        }
        $days = max(1, min(90, $days));
        $until = now('Asia/Dhaka')->format('Y-m-d');
        $since = now('Asia/Dhaka')->subDays($days - 1)->format('Y-m-d');
        $rows = [];
        $url = self::GRAPH."/act_$acct/insights";
        $query = [
            'level' => 'ad', 'time_increment' => 1, 'limit' => 500,
            'time_range' => json_encode(['since' => $since, 'until' => $until]),
            'fields' => 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,inline_link_clicks,account_currency,date_start',
        ];
        for ($page = 0; $page < 60 && $url; $page++) {
            $r = Http::timeout(40)->withToken($token)->get($url, $query);
            if (! $r->successful()) {
                $err = self::metaError($r->json());
                self::put('last_error', $err);

                return ['ok' => false, 'error' => $err];
            }
            foreach ((array) $r->json('data') as $d) {
                if (empty($d['ad_id']) || empty($d['date_start'])) {
                    continue;
                }
                $rows[] = [
                    'day' => substr((string) $d['date_start'], 0, 10), 'ad_id' => (string) $d['ad_id'],
                    'ad_name' => self::cut($d['ad_name'] ?? null), 'adset_id' => $d['adset_id'] ?? null, 'adset_name' => self::cut($d['adset_name'] ?? null),
                    'campaign_id' => $d['campaign_id'] ?? null, 'campaign_name' => self::cut($d['campaign_name'] ?? null),
                    'spend' => round((float) ($d['spend'] ?? 0), 2), 'impressions' => (int) ($d['impressions'] ?? 0),
                    'link_clicks' => (int) ($d['inline_link_clicks'] ?? 0), 'currency' => isset($d['account_currency']) ? substr((string) $d['account_currency'], 0, 3) : null,
                    'updated_at' => now('UTC')->format('Y-m-d H:i:s'),
                ];
            }
            $url = $r->json('paging.next');
            $query = []; // the next link already carries the query and token
        }
        DB::transaction(function () use ($since, $until, $rows) {
            DB::table('ad_spend_daily')->whereBetween('day', [$since, $until])->delete();
            foreach (array_chunk($rows, 300) as $chunk) {
                DB::table('ad_spend_daily')->insert($chunk);
            }
        });
        self::put('last_sync_at', now('UTC')->format('Y-m-d H:i:s'));
        self::put('last_error', null);

        return ['ok' => true, 'rows' => count($rows), 'since' => $since, 'until' => $until];
    }

    private static function cut(mixed $v): ?string
    {
        return is_string($v) && $v !== '' ? mb_substr($v, 0, 255) : null;
    }

    private static function metaError(mixed $j): string
    {
        $m = is_array($j) ? ($j['error']['message'] ?? null) : null;

        return mb_substr(is_string($m) && $m !== '' ? $m : 'Meta did not answer', 0, 300);
    }
}
