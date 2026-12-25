<?php

namespace App\Functions;

use App\Support\WhatsApp\WhatsApp;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/whatsapp (staff only)
 *  - send_order (staff): send a message about one order to its customer right now (invoice / notice from Orders).
 *  - overview, save, connect, disconnect, test (admin): the WhatsApp settings page.
 */
final class WhatsAppAdmin extends EdgeFunction
{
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
            $action = (string) ($b['action'] ?? '');
            $user = $request->user();
            if ($action === 'send_order') {
                return $this->sendOrder($b, (string) $user->id);
            }
            if ($action === 'ready') {
                $cfg = WhatsApp::config();

                return $this->json(['ready' => $cfg['enabled'] && WhatsApp::status()['state'] === 'connected']);
            }
            if (! $user->access()->hasRole('admin', 'super_admin')) {
                return $this->json(['error' => 'Only an admin can do this'], 403);
            }

            return match ($action) {
                'overview' => $this->json($this->overview()),
                'save' => $this->json(['config' => WhatsApp::saveConfig(is_array($b['config'] ?? null) ? $b['config'] : [])]),
                'connect' => $this->connect(),
                'disconnect' => $this->disconnect(),
                'test' => $this->test($b, (string) $user->id),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\JsonException) {
            return $this->json(['error' => 'Invalid request'], 400);
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 400);
        } catch (\Throwable $e) {
            Log::error('WHATSAPP_ADMIN_E01', ['m' => $e->getMessage()]);

            return $this->json(['error' => 'Something went wrong'], 500);
        }
    }

    private function overview(): array
    {
        $status = WhatsApp::status();
        $since = now('Asia/Dhaka')->startOfDay()->utc();
        $recent = DB::table('whatsapp_messages')->orderByDesc('created_at')->limit(50)
            ->get(['id', 'kind', 'order_id', 'phone', 'body', 'status', 'attempts', 'last_error', 'sent_at', 'created_at']);
        $numbers = DB::table('orders')->whereIn('id', $recent->pluck('order_id')->filter()->unique()->values())->pluck('order_number', 'id');

        return [
            'config' => WhatsApp::config(),
            'status' => ['running' => $status['running'], 'state' => $status['state'], 'qr' => $status['qr'], 'phone' => $status['phone']],
            // The scheduler (CLI) starts the connector; a running one proves both are in place, whatever this web process sees.
            'server' => ['node' => $status['running'] || WhatsApp::nodeBinary() !== null, 'bundle' => $status['running'] || WhatsApp::buildId() !== 'missing'],
            'counts' => [
                'sent_today' => WhatsApp::sentToday(),
                'queued' => DB::table('whatsapp_messages')->where('status', 'queued')->count(),
                'failed_today' => DB::table('whatsapp_messages')->whereIn('status', ['failed', 'no_whatsapp'])->where('created_at', '>=', $since)->count(),
            ],
            'admin_phones_used' => WhatsApp::adminPhones(),
            'messages' => $recent->map(fn ($m) => (array) $m + ['order_number' => $m->order_id ? ($numbers[$m->order_id] ?? null) : null])->all(),
        ];
    }

    private function connect(): Response
    {
        if (! WhatsApp::config()['enabled']) {
            return $this->json(['error' => 'Switch WhatsApp on and save first'], 400);
        }
        WhatsApp::requestPairing();

        return $this->json(['success' => true, 'status' => WhatsApp::status()]);
    }

    private function disconnect(): Response
    {
        WhatsApp::unlink();

        return $this->json(['success' => true]);
    }

    private function test(array $b, string $by): Response
    {
        $phone = (string) ($b['phone'] ?? '');
        if (! WhatsApp::normalize($phone)) {
            return $this->json(['error' => 'Enter a valid Bangladesh mobile number'], 400);
        }
        $r = WhatsApp::sendLogged('test', $phone, "✅ ChinaStoreBD WhatsApp test message.\nএই মেসেজটি পেলে WhatsApp সংযোগ ঠিকভাবে কাজ করছে।", null, $by);

        return $this->json(['result' => $r, 'success' => $r === 'sent'], $r === 'sent' ? 200 : 502);
    }

    /** One order's message (invoice / notice) to its customer, sent now. The text comes from the Orders screen. */
    private function sendOrder(array $b, string $by): Response
    {
        $id = (string) ($b['order_id'] ?? '');
        $text = trim(str_replace("\r\n", "\n", (string) ($b['text'] ?? '')));
        if ($text === '' || mb_strlen($text) > 4000) {
            return $this->json(['error' => 'Message is empty or too long'], 400);
        }
        $order = DB::table('orders')->where('id', $id)->where('is_deleted', 0)->first(['id', 'customer_phone']);
        if (! $order) {
            return $this->json(['error' => 'Order not found'], 404);
        }
        if (! WhatsApp::config()['enabled']) {
            return $this->json(['error' => 'WhatsApp sending is switched off (Settings → WhatsApp)', 'result' => 'off'], 400);
        }
        $phone = is_string($b['phone'] ?? null) && WhatsApp::normalize($b['phone']) ? $b['phone'] : (string) $order->customer_phone;
        $kind = in_array($b['kind'] ?? null, ['invoice', 'notice'], true) ? 'manual_'.$b['kind'] : 'manual_notice';
        $r = WhatsApp::sendLogged($kind, $phone, $text, $order->id, $by);
        $messages = ['sent' => null, 'not_on_whatsapp' => 'This number does not use WhatsApp', 'not_connected' => 'WhatsApp is not connected (Settings → WhatsApp)',
            'daily_limit' => "Today's WhatsApp limit is reached", 'send_failed' => 'WhatsApp did not accept the message. Try again.'];

        return $this->json(['result' => $r, 'success' => $r === 'sent', 'error' => $messages[$r] ?? 'Not sent'], $r === 'sent' ? 200 : 502);
    }

}
