<?php

namespace App\Functions;

use App\Support\Marketing\AdSpend;
use App\Support\Orders\OrderSource;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/ad-report
 *  - contact (anyone): count a click on the site's WhatsApp / Call / Messenger button, with the visit's source tags.
 *  - data (admin): ad spend per ad and contact clicks for a date range (YYYY-MM-DD, Bangladesh days).
 *  - settings_get, settings_save, test, sync (admin): the read-only Meta token and ad account used to fetch ad spend.
 *    The token is stored encrypted and never sent back to the browser.
 */
final class AdReport extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $b = is_array($b) ? $b : [];
            $action = (string) ($b['action'] ?? '');
            if ($action === 'contact') {
                return $this->contact($b);
            }
            if ($deny = $this->denyUnlessStaff($request)) {
                return $deny;
            }
            if (! $request->user()->access()->hasRole('admin', 'super_admin')) {
                return $this->json(['error' => 'Only an admin can do this'], 403);
            }

            return match ($action) {
                'settings_get' => $this->json(['settings' => $this->settings()]),
                'settings_save' => $this->save($b),
                'test' => $this->json(AdSpend::test()),
                'sync' => $this->json(AdSpend::sync((int) ($b['days'] ?? 30))),
                'data' => $this->data((string) ($b['from'] ?? ''), (string) ($b['to'] ?? '')),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\JsonException) {
            return $this->json(['error' => 'Invalid request'], 400);
        } catch (\Throwable $e) {
            Log::error('AD_REPORT_E01', ['m' => $e->getMessage()]);

            return $this->json(['error' => 'Something went wrong'], 500);
        }
    }

    private function settings(): array
    {
        return [
            'has_token' => AdSpend::token() !== null, 'account_id' => AdSpend::account(),
            'account_name' => AdSpend::get('account_name'), 'currency' => AdSpend::get('currency'),
            'last_sync_at' => AdSpend::get('last_sync_at'), 'last_error' => AdSpend::get('last_error'),
            'fx_rate' => ($r = AdSpend::get('fx_rate')) !== null ? (float) $r : null,
        ];
    }

    private function save(array $b): Response
    {
        $acct = preg_replace('/^act_/', '', trim((string) ($b['account_id'] ?? '')));
        if ($acct !== '' && ! preg_match('/^\d{5,25}$/', $acct)) {
            return $this->json(['error' => 'The ad account ID is the number after act_ (digits only)'], 422);
        }
        AdSpend::put('account_id', $acct !== '' ? $acct : null);
        if (array_key_exists('fx_rate', $b)) {
            $fx = is_numeric($b['fx_rate']) ? (float) $b['fx_rate'] : 0.0;
            if ($b['fx_rate'] !== null && $b['fx_rate'] !== '' && ($fx < 1 || $fx > 1000)) {
                return $this->json(['error' => 'Taka per 1 unit of the ad account currency must be between 1 and 1000'], 422);
            }
            AdSpend::put('fx_rate', $fx >= 1 ? (string) round($fx, 4) : null);
        }
        if (array_key_exists('token', $b)) {
            $t = trim((string) $b['token']);
            if ($t !== '' && (strlen($t) < 40 || strlen($t) > 600 || preg_match('/\s/', $t))) {
                return $this->json(['error' => 'That does not look like a Meta access token'], 422);
            }
            AdSpend::put('token_enc', $t === '' ? null : Crypt::encryptString($t));
        }

        return $this->json(['settings' => $this->settings()]);
    }

    private function data(string $from, string $to): Response
    {
        $ok = fn (string $d) => (bool) preg_match('/^\d{4}-\d{2}-\d{2}$/', $d);
        $spend = DB::table('ad_spend_daily')->when($ok($from), fn ($q) => $q->where('day', '>=', $from))->when($ok($to), fn ($q) => $q->where('day', '<=', $to))
            ->groupBy('ad_id')->selectRaw('ad_id, MAX(ad_name) ad_name, MAX(adset_id) adset_id, MAX(adset_name) adset_name, MAX(campaign_id) campaign_id, MAX(campaign_name) campaign_name, SUM(spend) spend, SUM(impressions) impressions, SUM(link_clicks) link_clicks')
            ->limit(5000)->get()->map(fn ($r) => (array) $r + ['spend' => (float) $r->spend])->all();
        $clicks = DB::table('contact_clicks')->when($ok($from), fn ($q) => $q->where('day', '>=', $from))->when($ok($to), fn ($q) => $q->where('day', '<=', $to))
            ->groupBy('channel', 'page', 'src_channel', 'ad_key')->selectRaw('channel, page, src_channel, ad_key, SUM(clicks) clicks')->limit(5000)->get()
            ->map(fn ($r) => (array) $r + ['clicks' => (int) $r->clicks])->all();

        return $this->json(['spend' => $spend, 'clicks' => $clicks]);
    }

    private function contact(array $b): Response
    {
        $ch = (string) ($b['channel'] ?? '');
        if (! in_array($ch, ['whatsapp', 'call', 'messenger'], true)) {
            return $this->json(['error' => 'Invalid channel'], 400);
        }
        $page = (string) ($b['page'] ?? '/');
        $page = preg_match('#^/[A-Za-z0-9/_\-.%]{0,118}$#', $page) ? strtolower($page) : '/';
        if (preg_match('#^/(admin|account|dashboard)#', $page)) {
            return $this->json(['ok' => true]);
        }
        $src = OrderSource::fromVisit($b['source'] ?? null);
        $key = $src['ad_id'] ?: mb_substr((string) ($src['utm_campaign'] ?? ''), 0, 60);
        $day = now('Asia/Dhaka')->format('Y-m-d');
        $where = ['day' => $day, 'channel' => $ch, 'page' => $page, 'src_channel' => $src['src_channel'], 'ad_key' => $key];
        if (DB::table('contact_clicks')->where($where)->increment('clicks') === 0) {
            try {
                DB::table('contact_clicks')->insert($where + ['clicks' => 1]);
            } catch (\Illuminate\Database\QueryException) {
                DB::table('contact_clicks')->where($where)->increment('clicks'); // inserted by a parallel click
            }
        }

        return $this->json(['ok' => true]);
    }
}
