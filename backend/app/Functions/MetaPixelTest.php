<?php

namespace App\Functions;

use App\Support\Meta\MetaCapi;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/meta-pixel-test (admin): one PageView with a Test Event Code to the main Pixel or one additional Pixel,
 * using that Pixel's own saved Conversions API token. It shows only in Events Manager → Test Events; nothing is logged
 * or counted as a live event.
 */
final class MetaPixelTest extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($deny = $this->denyUnlessStaff($request)) {
            return $deny;
        }
        if (! $request->user()->access()->hasRole('admin', 'super_admin')) {
            return $this->json(['error' => 'Only an admin can do this'], 403);
        }
        $b = json_decode($request->getContent(), true);
        $b = is_array($b) ? $b : [];
        $code = trim((string) ($b['test_event_code'] ?? ''));
        if (! preg_match('/^[A-Za-z0-9_-]{2,40}$/', $code)) {
            return $this->json(['error' => 'Enter the Test Event Code from Events Manager → that Pixel → Test Events'], 422);
        }
        $rows = DB::table('site_settings')->whereIn('key', ['meta_tracking_config', 'meta_tracking_secrets'])->pluck('value', 'key');
        $config = json_decode((string) ($rows['meta_tracking_config'] ?? ''), true) ?: [];
        $pixel = (string) ($b['pixel'] ?? 'main');
        if ($pixel === 'main') {
            $endpoint = (string) (($config['dataset_id'] ?? null) ?: ($config['pixel_id'] ?? ''));
            $token = (string) ((json_decode((string) ($rows['meta_tracking_secrets'] ?? ''), true) ?: [])['capi_access_token'] ?? '');
        } else {
            $endpoint = $pixel;
            $listed = collect($config['extra_pixels'] ?? [])->contains(fn ($p) => is_array($p) && (string) ($p['id'] ?? '') === $pixel);
            $raw = DB::table('site_settings')->where('key', 'meta_extra_capi_'.$pixel)->value('value');
            $token = $listed && preg_match('/^\d{5,30}$/', $pixel) ? (string) ((json_decode((string) $raw, true) ?: [])['token'] ?? '') : '';
        }
        if (! preg_match('/^\d{5,30}$/', $endpoint) || $token === '') {
            return $this->json(['ok' => false, 'error' => 'This Pixel has no saved access token yet']);
        }
        $event = [
            'event_name' => 'PageView', 'event_id' => 'admin_test_'.Str::uuid(), 'event_time' => time(), 'action_source' => 'website',
            'event_source_url' => (string) (($config['site_url'] ?? null) ?: 'https://zabely.com'),
            'user_data' => ['client_ip_address' => (string) $request->ip(), 'client_user_agent' => (string) $request->userAgent()],
        ];
        try {
            $r = Http::timeout(15)->withBody(json_encode(['data' => [$event], 'test_event_code' => $code], JSON_UNESCAPED_SLASHES), 'application/json')
                ->post(MetaCapi::GRAPH.'/'.$endpoint.'/events?access_token='.$token);
        } catch (\Throwable) {
            return $this->json(['ok' => false, 'error' => 'Meta did not answer; try again']);
        }

        return $this->json($r->successful()
            ? ['ok' => true, 'events_received' => (int) $r->json('events_received')]
            : ['ok' => false, 'error' => mb_substr((string) ($r->json('error.message') ?? 'Meta refused the event'), 0, 300)]);
    }
}
