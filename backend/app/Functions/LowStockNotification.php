<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use App\Support\Sms\SmsText;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/low-stock-notification: SMS the admin phone a list of low / critical
 * stock (Inventory → "Send alert", Settings → test). Staff sign-in required: the live function also
 * accepted the public site key, so anyone could make it text the admin.
 */
final class LowStockNotification extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        $body = $request->isMethod('POST') ? json_decode($request->getContent(), true) : null;
        if (is_array($body) && ($body['action'] ?? null) === 'setup-cron') {
            $h = is_numeric($body['hour'] ?? null) ? (int) $body['hour'] : 9;
            $m = is_numeric($body['minute'] ?? null) ? (int) $body['minute'] : 0;
            $utc = ($h - 6 + 24) % 24;
            $pad = fn (int $n) => str_pad((string) $n, 2, '0', STR_PAD_LEFT);

            return $this->json(['success' => true, 'message' => 'Cron configuration ready', 'cron_expression' => "$m $utc * * *",
                'utc_time' => $pad($utc).':'.$pad($m).' UTC', 'bst_time' => $pad($h).':'.$pad($m).' BST',
                'note' => 'To enable scheduled alerts, run the cron setup SQL in your Supabase dashboard']);
        }
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            [$status, $out] = self::run();

            return $this->json($out, $status);
        } catch (\Throwable $e) {
            Log::error('LOW_STOCK_NOTIFICATION_E03', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error', 'details' => $e->getMessage() ?: 'Unknown error'], 500);
        }
    }

    /** @return array{0: int, 1: array} */
    public static function run(): array
    {
        $cfg = OrderNotifier::setting('inventory_alerts');
        if (! $cfg || empty($cfg['is_enabled'])) {
            return [200, ['message' => 'Inventory alerts are disabled']];
        }
        if (empty($cfg['admin_phone'])) {
            return [400, ['error' => 'Admin phone number not configured']];
        }
        $sms = OrderNotifier::setting('sms_config');
        if (! $sms || empty($sms['is_enabled']) || empty($sms['api_key'])) {
            return [400, ['error' => 'SMS service not configured or disabled']];
        }
        $items = DB::table('product_variants as v')->join('products as p', 'p.id', '=', 'v.product_id')
            ->leftJoin('sizes as s', 's.id', '=', 'v.size_id')->leftJoin('colors as c', 'c.id', '=', 'v.color_id')
            ->where('p.is_active', 1)->where('v.stock', '<=', $cfg['low_stock_threshold'] ?? 0)
            ->orderBy('v.stock')->get(['v.stock', 'p.name_en', 's.name as size', 'c.name as color']);
        if ($items->isEmpty()) {
            return [200, ['message' => 'No low stock items found']];
        }
        $criticalAt = $cfg['critical_stock_threshold'] ?? 0;
        $critical = $items->filter(fn ($i) => $i->stock <= $criticalAt)->values();
        $low = $items->filter(fn ($i) => $i->stock > $criticalAt)->values();
        $toSms = fn ($list) => $list->map(fn ($i) => ['name' => $i->name_en.' ('.(implode('/', array_filter([$i->size, $i->color])) ?: 'Default').')',
            'stock' => (int) $i->stock])->all();
        $messages = [];
        if (! empty($cfg['notify_on_critical']) && $critical->isNotEmpty()) {
            $messages[] = SmsText::lowStock(true, $toSms($critical))['text'];
        }
        if (! empty($cfg['notify_on_low']) && $low->isNotEmpty()) {
            $messages[] = SmsText::lowStock(false, $toSms($low))['text'];
        }
        if ($messages === []) {
            return [200, ['message' => 'No alerts to send based on configuration']];
        }
        $ok = 0;
        foreach ($messages as $message) {
            $r = BulkSmsBd::send(SmsPolicy::formatLoose((string) $cfg['admin_phone']), $message, (string) $sms['api_key'], (string) ($sms['sender_id'] ?? ''), false);
            // phone is required; the live code set only phone_number, so these log rows were never saved.
            Rows::insert('sms_logs', ['phone' => $cfg['admin_phone'], 'phone_number' => $cfg['admin_phone'], 'message' => $message, 'status' => $r['success'] ? 'sent' : 'failed',
                'provider_response' => $r['response'], 'error_message' => ($r['error'] ?? null) ?: null,
                'sent_at' => $r['success'] ? now('UTC')->format('Y-m-d H:i:s.u') : null]);
            $ok += (int) $r['success'];
        }

        return [200, ['success' => $ok > 0, 'message' => "Sent $ok/".count($messages).' notifications',
            'criticalCount' => $critical->count(), 'lowStockCount' => $low->count()]];
    }
}
