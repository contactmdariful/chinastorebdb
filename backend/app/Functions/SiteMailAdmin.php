<?php

namespace App\Functions;

use App\Support\Mail\SiteMail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/site-mail: the shop's SMTP e-mail, for admins only (the log holds customers' addresses).
 *  - get / save: SMTP details, From / Reply-to, limits, alert addresses and the mail texts. The password is write-only.
 *  - test:  send one test mail to an address and say plainly what went wrong if it did not arrive.
 *  - dns:   SPF / DKIM / DMARC findings for the From address's domain.
 *  - log:   the latest messages with counts (queued / sent / failed), optionally one status.
 *  - retry: queue a failed message once more.
 */
final class SiteMailAdmin extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        if (! $request->user()->access()->hasRole('admin', 'super_admin')) {
            return $this->json(['error' => 'Only an admin can change e-mail settings'], 403);
        }
        $b = json_decode($request->getContent(), true);
        $b = is_array($b) ? $b : [];

        return match ((string) ($b['action'] ?? '')) {
            'get' => $this->json(['config' => SiteMail::config(), 'sent_today' => SiteMail::sentToday()]),
            'save' => $this->save($b),
            'test' => $this->test($b),
            'dns' => $this->dns(),
            'log' => $this->log((string) ($b['status'] ?? '')),
            'retry' => $this->json(['ok' => SiteMail::retry((string) ($b['id'] ?? ''))]),
            default => $this->json(['error' => 'Invalid action'], 400),
        };
    }

    private function save(array $b): Response
    {
        try {
            return $this->json(['config' => SiteMail::saveConfig(is_array($b['config'] ?? null) ? $b['config'] : [])]);
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 422);
        }
    }

    private function test(array $b): Response
    {
        $to = strtolower(trim((string) ($b['to'] ?? '')));
        if (! filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return $this->json(['error' => 'Enter a valid e-mail address to send the test to'], 422);
        }
        $cfg = SiteMail::config();
        if ($cfg['host'] === '' || $cfg['from_address'] === '') {
            return $this->json(['ok' => false, 'error' => 'Save the SMTP host and the From address first']);
        }
        // Sends even while "Send e-mail" is off, so the details can be proven before switching it on.
        $err = SiteMail::sendNow($to, 'Test mail from '.$cfg['from_name'], "This is a test mail from your shop's admin.\n\nIf you can read it, your SMTP details work.\nSent ".now('Asia/Dhaka')->format('d M Y, h:i A').' (Dhaka time).', $cfg);

        return $this->json($err === null ? ['ok' => true] : ['ok' => false, 'error' => $err]);
    }

    private function dns(): Response
    {
        $from = SiteMail::config()['from_address'];
        $domain = str_contains($from, '@') ? strtolower(substr(strrchr($from, '@'), 1)) : '';
        if ($domain === '') {
            return $this->json(['error' => 'Save a From address first'], 422);
        }

        return $this->json(SiteMail::dnsCheck($domain));
    }

    private function log(string $status): Response
    {
        $counts = DB::table('mail_messages')->where('created_at', '>=', now()->subDays(30))->groupBy('status')->selectRaw('status, COUNT(*) n')->pluck('n', 'status');
        $rows = DB::table('mail_messages')->when(in_array($status, ['queued', 'sent', 'failed', 'expired'], true), fn ($q) => $q->where('status', $status))
            ->orderByDesc('created_at')->limit(100)
            ->get(['id', 'kind', 'order_id', 'to_email', 'subject', 'status', 'attempts', 'last_error', 'sent_at', 'created_at']);

        return $this->json(['counts' => $counts, 'messages' => $rows, 'sent_today' => SiteMail::sentToday()]);
    }
}
