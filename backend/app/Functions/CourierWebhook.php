<?php

namespace App\Functions;

use App\Support\Courier\CourierApi;
use App\Support\Courier\CourierDb;
use App\Support\Courier\CourierReturn;
use App\Support\Courier\CourierStatus;
use App\Support\Courier\Drivers\Driver;
use App\Support\Sms\OrderNotifier;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Status pushes from the couriers. Each courier posts to its own address,
 * /functions/v1/courier-webhook/{code}/{private token}; Steadfast may instead send the API Secret as a
 * Bearer token (as before). Pathao and Carrybee also expect their secret echoed back with HTTP 202.
 * Same rules as polling (CourierDb::apply). webhook_logs never get the body, headers, IP, provider text
 * or a token — only fixed labels.
 */
final class CourierWebhook extends EdgeFunction
{
    private const MAX_BODY = 64 * 1024;

    private const REF = '/^[A-Za-z0-9_-]{1,64}$/';

    private const AUTH_HINTS = ['no_token', 'no_secret_saved', 'token_is_api_key', 'token_is_site_key', 'token_mismatch'];

    private const DIAGNOSTIC_ERRORS = ['Invalid JSON payload', 'Unable to determine courier source', 'Invalid webhook signature', 'Unknown courier type',
        'Database error', 'Order not found', 'Failed to update order', 'Internal server error'];

    private const PROCESSING_RESULTS = ['error', 'order_not_found', 'success', 'no_change'];

    private const INTERNAL_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled', 'abandoned'];

    /** @var array<string, string> headers the verified courier expects on every answer */
    private array $echo = [];

    private int $okStatus = 200;

    /** @var array{source: string, auth: string} */
    private array $log = ['source' => 'unknown', 'auth' => 'not_established'];

    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-webhook-signature, x-steadfast-signature, x-pathao-signature, x-redx-signature, Authorization']
            + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        $this->echo = [];
        $this->okStatus = 200;
        $response = $this->receive($request, $subpath);
        foreach ($this->echo as $name => $value) {
            $response->headers->set($name, $value);
        }

        return $response;
    }

    private function receive(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $text = $request->getContent();
            if (intdiv(strlen((string) mb_convert_encoding($text, 'UTF-16LE', 'UTF-8')), 2) > self::MAX_BODY) {
                return $this->json(['error' => 'Payload too large'], 413);
            }
            $body = json_decode($text, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                $this->writeLog(['processing_result' => 'error', 'error_message' => 'Invalid JSON payload', 'response_success' => false]);

                return $this->json(['error' => 'Invalid JSON payload'], 400);
            }
            $body = is_array($body) && ! array_is_list($body) ? $body : [];

            // Reachability ping from the admin "Test Connection" button — no signature needed.
            if (($body['test'] ?? null) === true) {
                return $this->json(['success' => true, 'message' => 'Webhook endpoint reachable']);
            }

            [$courier, $urlToken] = $this->courier($request, $body, $subpath);
            if ($courier === null) {
                $this->writeLog(['processing_result' => 'error', 'error_message' => 'Unable to determine courier source', 'response_success' => false]);

                return $this->json(['error' => 'Unable to determine courier source'], 400);
            }
            $config = DB::table('couriers')->where('code', $courier)->where('is_active', 1)->first();
            $driver = $config ? Driver::for($courier, $config) : null;
            $valid = $config !== null && $this->verify($request, $courier, $config, $urlToken);
            $this->log = $valid && CourierStatus::isProvider($courier)
                ? ['source' => $courier, 'auth' => 'verified']
                : ['source' => 'unknown', 'auth' => $valid ? 'not_established' : 'failed'];

            if (! $valid) {
                Log::error('COURIER_WEBHOOK_E08');
                $this->writeLog(['processing_result' => 'error', 'error_message' => 'Invalid webhook signature', 'response_success' => false,
                    'auth_hint' => $courier === 'steadfast' ? $this->authHint($request, $config->api_key ?? null, $config->api_secret ?? null) : null]);

                return $this->json(['error' => 'Invalid signature'], 401);
            }
            if ($driver === null) {
                $this->writeLog(['processing_result' => 'error', 'error_message' => 'Unknown courier type', 'response_success' => false]);

                return $this->json(['error' => 'Unknown courier'], 400);
            }
            $this->prepareAnswer($request, $courier, $config);
            // Address checks the courier sends when the webhook is saved.
            if (in_array($body['event'] ?? ($body['type'] ?? null), ['webhook_integration', 'handshake'], true)) {
                return $this->json(['success' => true, 'message' => 'Webhook connected'], $this->okStatus);
            }

            $payload = $driver->parseWebhook($body);

            // Find the order by consignment id or tracking code (plain tokens only).
            $cid = self::safeRef($payload['consignment_id']);
            $tcode = self::safeRef($payload['tracking_code']);
            $order = null;
            $reference = self::safeRef($payload['reference']);
            if ($cid !== null || $tcode !== null || $reference !== null) {
                try {
                    $found = DB::table('orders')->where(function ($q) use ($cid, $tcode) {
                        if ($cid !== null) {
                            $q->orWhere('consignment_id', $cid);
                        }
                        if ($tcode !== null) {
                            $q->orWhere('tracking_code', $tcode);
                        }
                    })->when($cid === null && $tcode === null, fn ($q) => $q->whereRaw('1 = 0'))
                        ->limit(2)->get(['id', 'status', 'order_number', 'consignment_id', 'courier_id']);
                    // Our order id travels with the parcel as the courier's invoice / merchant order id.
                    if ($found->isEmpty() && $reference !== null) {
                        $found = DB::table('orders')->where('id', $reference)->where('courier_id', $config->id)
                            ->limit(2)->get(['id', 'status', 'order_number', 'consignment_id', 'courier_id']);
                    }
                } catch (\Throwable) {
                    Log::error('COURIER_WEBHOOK_E09');
                    $this->writeLog(['status_received' => $payload['status'], 'processing_result' => 'error', 'error_message' => 'Database error', 'response_success' => false]);

                    return $this->json(['error' => 'Database error'], 500);
                }
                $order = $found->count() === 1 ? $found[0] : null;
            }
            if (! $order) {
                $this->writeLog(['status_received' => $payload['status'], 'processing_result' => 'order_not_found', 'error_message' => 'Order not found', 'response_success' => true]);

                return $this->json(['success' => true, 'message' => 'Order not found, webhook acknowledged', 'consignment_id' => $payload['consignment_id']], $this->okStatus);
            }

            // Steadfast "tracking_update": store the message only; it never changes the order status.
            if ($courier === 'steadfast' && CourierApi::js($body['notification_type'] ?? '') === 'tracking_update') {
                $message = self::clean($body['tracking_message'] ?? null);
                if ($message !== '' && $cid !== null && $order->consignment_id === $cid) {
                    try {
                        DB::table('courier_tracking_messages')->insert(['id' => (string) Str::uuid(), 'order_id' => $order->id, 'provider' => 'steadfast',
                            'consignment_id' => $cid, 'message' => $message,
                            'provider_time' => ! empty($body['updated_at']) ? mb_substr(self::clean($body['updated_at']), 0, 40) : null]);
                    } catch (QueryException $e) {
                        // Duplicate deliveries hit the unique index and are acknowledged without a second row.
                        if (($e->errorInfo[1] ?? null) !== 1062) {
                            Log::error('COURIER_WEBHOOK_E10');
                        }
                    }
                    if ($sig = CourierReturn::signal($message)) {
                        if (CourierDb::returnSignal($order->id, $sig, 'webhook', $message)['result'] === 'failed') {
                            Log::error('COURIER_WEBHOOK_E14');
                        }
                    }
                }

                self::recordCharges($order->id, $payload);

                return $this->json(['status' => 'success', 'message' => 'Tracking update received']);
            }

            // Notes about the parcel (price or weight edited, payment made) are not a delivery step and must not
            // replace the last real status.
            if (in_array($payload['status'], ['order.updated', 'order.paid'], true)) {
                self::recordCharges($order->id, $payload);

                return $this->json(['success' => true, 'message' => 'Received'], $this->okStatus);
            }

            $classified = CourierStatus::classify($courier, $payload['status']);
            $decision = CourierStatus::applyWebhook($order->id, $classified);
            if ($decision['result'] === 'failed') {
                Log::error('COURIER_WEBHOOK_E11');
                $this->writeLog(['order_id' => $order->id, 'order_number' => $order->order_number, 'status_received' => $classified['knownStatus'],
                    'processing_result' => 'error', 'error_message' => 'Failed to update order', 'response_success' => false]);

                return $this->json(['error' => 'Failed to update order', 'details' => 'Status could not be applied'], 500);
            }
            $newStatus = $decision['status'] ?? $order->status;
            $applied = $decision['result'] === 'applied';
            self::recordCharges($order->id, $payload);
            if ($signal = CourierStatus::returnSignal($classified['rawStatus'])) {
                if (CourierDb::returnSignal($order->id, $signal, 'webhook', $courier.': '.$classified['rawStatus'])['result'] === 'failed') {
                    Log::error('COURIER_WEBHOOK_E14');
                }
            }

            // Only a status the database actually applied is announced; duplicates/stale/ignored never notify.
            if ($applied && $newStatus !== 'partial_delivered') {
                try {
                    OrderNotifier::handle(['order_id' => $order->id, 'new_status' => $newStatus, 'tracking_code' => $payload['tracking_code']], false);
                } catch (\Throwable) {
                    Log::error('COURIER_WEBHOOK_E12');
                }
            }
            $this->writeLog(['order_id' => $order->id, 'order_number' => $order->order_number, 'status_received' => $classified['knownStatus'],
                'status_mapped' => $newStatus, 'processing_result' => $applied ? 'success' : 'no_change', 'response_success' => true,
                'delivery_charge' => $payload['charge']]);

            return $this->json(['success' => true, 'order_id' => $order->id, 'order_number' => $order->order_number,
                'previous_status' => $order->status, 'new_status' => $newStatus, 'courier_status' => $payload['status'],
                'status_result' => $decision['result']], $this->okStatus);
        } catch (\Throwable $e) {
            Log::error('COURIER_WEBHOOK_E13', ['error' => $e->getMessage()]);
            $this->writeLog(['processing_result' => 'error', 'error_message' => 'Internal server error', 'response_success' => false]);

            return $this->json(['error' => 'Internal server error'], 500);
        }
    }

    // --- which courier, and is it really them -------------------------------------------------------

    /** @return array{0: ?string, 1: string} courier code and the token from the address */
    private function courier(Request $request, array $body, string $subpath): array
    {
        $q = $request->query('token');
        $parts = array_values(array_filter(explode('/', $subpath), fn ($p) => $p !== ''));
        foreach ($parts as $i => $part) {
            if (CourierStatus::isProvider(strtolower($part))) {
                return [strtolower($part), (string) ($parts[$i + 1] ?? (is_string($q) ? $q : ''))];
            }
        }
        $token = is_string($q) ? $q : '';
        if (! empty($body['courier'])) {
            return [mb_strtolower(CourierApi::js($body['courier'])), $token];
        }
        // The address without a courier name is the Steadfast one set up earlier.
        if (! empty($body['notification_type']) || ! empty($body['cn_id']) || ! empty($body['consignment_id'])) {
            return ['steadfast', $token];
        }

        return [null, $token];
    }

    private function verify(Request $request, string $courier, object $config, string $urlToken): bool
    {
        if (self::safeEqual($urlToken, (string) ($config->webhook_token ?? ''))) {
            return true;
        }
        // Or the secret saved for this courier's webhook page, sent back in its own header.
        $own = self::setting($config, 'webhook_secret');
        if ($own !== '') {
            $sent = match ($courier) {
                'pathao' => [$request->header('X-Pathao-Signature')],
                'carrybee' => [$request->header('X-CB-Webhook-Integration-Header')],
                'paperfly' => [$request->header('x-paperfly-secret'), $request->header('secret-key')],
                'steadfast' => $this->steadfastTokens($request),
                default => [],
            };
            foreach ($sent as $value) {
                if (self::safeEqual((string) $value, $own)) {
                    return true;
                }
            }
        }
        if ($courier !== 'steadfast') {
            Log::error('COURIER_WEBHOOK_E03');

            return false;
        }
        // Steadfast webhooks are unsigned: a shared secret via Bearer, X-Api-Key or ?token=.
        $secret = (string) ($config->api_secret ?? '');
        if ($secret === '') {
            Log::error('COURIER_WEBHOOK_E01');

            return false;
        }
        foreach ($this->steadfastTokens($request) as $t) {
            if (self::safeEqual($t, $secret)) {
                return true;
            }
        }
        Log::error('COURIER_WEBHOOK_E02');

        return false;
    }

    /** Fixed for every merchant: shown on Pathao's webhook page and sent by Pathao's own plugin. */
    private const PATHAO_INTEGRATION_SECRET = 'f3992ecc-59da-4cbe-a049-a13da2018d51';

    /**
     * Pathao and Carrybee accept an answer only with status 202 and their header: Pathao its integration
     * secret (not the merchant's own Secret), Carrybee the secret set on its webhook page.
     */
    private function prepareAnswer(Request $request, string $courier, object $config): void
    {
        [$name, $value] = match ($courier) {
            'pathao' => ['X-Pathao-Merchant-Webhook-Integration-Secret',
                self::setting($config, 'integration_secret') ?: self::PATHAO_INTEGRATION_SECRET],
            'carrybee' => ['X-CB-Webhook-Integration-Header',
                self::setting($config, 'webhook_secret') ?: trim((string) $request->header('X-CB-Webhook-Integration-Header'))],
            default => [null, ''],
        };
        if ($name === null) {
            return;
        }
        $this->okStatus = 202;
        if (preg_match('/^[\x21-\x7E]{1,200}$/', $value)) {
            $this->echo[$name] = $value;
        }
    }

    private static function setting(object $config, string $key): string
    {
        $settings = json_decode((string) ($config->settings ?? ''), true);
        $v = is_array($settings) ? ($settings[$key] ?? '') : '';

        return is_scalar($v) ? trim((string) $v) : '';
    }

    /** @return array{0: string, 1: string, 2: string} bearer, X-Api-Key, ?token= */
    private function steadfastTokens(Request $request): array
    {
        $bearer = trim(preg_replace('/^Bearer\s+/i', '', (string) $request->header('authorization')));
        $q = $request->query('token');

        return [$bearer, trim((string) $request->header('x-api-key')), is_string($q) ? trim($q) : ''];
    }

    /** Where a rejected Steadfast token came from and what it matched — never the token itself. */
    private function authHint(Request $request, ?string $apiKey, ?string $secret): string
    {
        if (! $secret) {
            return 'no_secret_saved';
        }
        [$bearer, $header, $query] = $this->steadfastTokens($request);
        $token = $bearer ?: ($header ?: $query);
        if ($token === '') {
            return 'no_token';
        }
        if ($apiKey && self::safeEqual($token, $apiKey)) {
            return 'token_is_api_key';
        }
        if (str_starts_with($token, 'eyJ') || str_starts_with($token, 'sb_publishable_')) {
            return 'token_is_site_key';
        }

        return 'token_mismatch';
    }

    private static function safeEqual(string $a, string $b): bool
    {
        return $a !== '' && $b !== '' && strlen($a) === strlen($b) && hash_equals($a, $b);
    }

    /**
     * The charge the courier actually took and the cash it collected, when its message carries them.
     * Kept on the order for profit; a payment statement or a staff entry is never overwritten.
     */
    private static function recordCharges(string $orderId, array $payload): void
    {
        $charge = $payload['charge'];
        $cod = $payload['cod'];
        if ($charge === null && $cod === null) {
            return;
        }
        try {
            $o = DB::table('orders')->where('id', $orderId)->first(['courier_charge_source']);
            if (! $o || in_array($o->courier_charge_source, ['statement', 'manual'], true)) {
                return;
            }
            $changes = ['courier_charge_source' => 'webhook'];
            if ($charge !== null) {
                $changes['courier_charge'] = $charge;
            }
            if ($cod !== null) {
                $changes['cod_collected'] = $cod;
            }
            DB::table('orders')->where('id', $orderId)->update($changes);
        } catch (\Throwable) {
            Log::error('COURIER_WEBHOOK_E15');
        }
    }

    private static function safeRef(string $v): ?string
    {
        $v = trim($v);

        return $v !== '' && $v !== 'undefined' && $v !== 'null' && preg_match(self::REF, $v) ? $v : null;
    }

    /** Control characters out (newlines/tabs kept), trimmed, at most 1000 characters. */
    private static function clean(mixed $v): string
    {
        $s = $v === null ? '' : CourierApi::js($v);

        return mb_substr(trim(preg_replace('/[\x{0000}-\x{0008}\x{000B}\x{000C}\x{000E}-\x{001F}\x{007F}]/u', '', $s) ?? ''), 0, 1000);
    }

    // --- diagnostics -------------------------------------------------------------------------------

    private function writeLog(array $d): void
    {
        $ctx = $this->log;
        $validCtx = (CourierStatus::isProvider($ctx['source']) && $ctx['auth'] === 'verified')
            || ($ctx['source'] === 'unknown' && in_array($ctx['auth'], ['failed', 'not_established'], true));
        if (! $validCtx) {
            Log::error('COURIER_WEBHOOK_E05');

            return;
        }
        $hint = $d['auth_hint'] ?? null;
        $orderId = $d['order_id'] ?? null;
        $number = $d['order_number'] ?? null;
        try {
            DB::table('webhook_logs')->insert([
                'id' => (string) Str::uuid(),
                'source' => $ctx['source'], 'courier_code' => $ctx['source'],
                'payload' => json_encode((in_array($hint, self::AUTH_HINTS, true)
                    ? ['authentication_outcome' => $ctx['auth'], 'auth_hint' => $hint] : ['authentication_outcome' => $ctx['auth']])
                    + (isset($d['delivery_charge']) ? ['delivery_charge' => $d['delivery_charge']] : [])),
                'order_id' => is_string($orderId) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $orderId) ? $orderId : null,
                'order_number' => is_string($number) && preg_match('/^[0-9]{1,20}$/', $number) ? $number : null,
                'status_received' => CourierStatus::isProvider($ctx['source']) && CourierStatus::isKnown($ctx['source'], $d['status_received'] ?? null) ? $d['status_received'] : null,
                'status_mapped' => in_array($d['status_mapped'] ?? '', self::INTERNAL_STATUSES, true) ? $d['status_mapped'] : null,
                'processing_result' => in_array($d['processing_result'], self::PROCESSING_RESULTS, true) ? $d['processing_result'] : 'error',
                'error_message' => in_array($d['error_message'] ?? '', self::DIAGNOSTIC_ERRORS, true) ? $d['error_message'] : null,
                'request_headers' => null,
                'response_sent' => is_bool($d['response_success'] ?? null) ? json_encode(['success' => $d['response_success']]) : null,
                'ip_address' => null,
                'processed_at' => now('UTC')->format('Y-m-d H:i:s.u'),
            ]);
        } catch (\Throwable) {
            Log::error('COURIER_WEBHOOK_E06');
        }
    }
}
