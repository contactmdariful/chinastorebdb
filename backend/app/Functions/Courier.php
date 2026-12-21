<?php

namespace App\Functions;

use App\Support\Courier\CourierApi;
use App\Support\Db\Rows;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/courier: /courier/create-consignment (book a parcel and mark the order
 * shipped), /courier/track, /courier/get-areas. Admin, super admin and manager only.
 */
final class Courier extends EdgeFunction
{
    private const ROLES = ['admin', 'super_admin', 'manager'];

    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version']
            + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        try {
            if (! str_starts_with((string) $request->header('Authorization'), 'Bearer ')) {
                return $this->json(['error' => 'Unauthorized'], 401);
            }
            $user = $request->user();
            if (! $user) {
                Log::error('COURIER_E01');

                return $this->json(['error' => 'Unauthorized'], 401);
            }
            if (array_intersect($user->access()->roles, self::ROLES) === []) {
                return $this->json(['error' => 'Admin access required'], 403);
            }

            $segments = explode('/', trim($subpath, '/'));
            $action = $subpath === '' ? 'courier' : end($segments);

            if ($action === 'create-consignment' && $request->isMethod('POST')) {
                return $this->createConsignment($this->body($request));
            }
            if ($action === 'track' && $request->isMethod('POST')) {
                return $this->track($this->body($request));
            }
            if ($action === 'get-areas' && $request->isMethod('GET')) {
                $code = $request->query('courier');
                if (! $code) {
                    return $this->json(['error' => 'Courier code required'], 400);
                }
                $courier = DB::table('couriers')->where('code', strtolower((string) $code))->where('is_active', 1)->first();
                if (! $courier) {
                    return $this->json(['error' => "Courier $code not found or inactive"], 404);
                }

                return $this->json(['success' => true, 'areas' => [], 'message' => 'Area fetching for specific courier not yet implemented']);
            }

            return $this->json(['error' => 'Invalid action'], 400);
        } catch (\Throwable $e) {
            Log::error('COURIER_E03', ['error' => $e->getMessage()]);

            return $this->json(['error' => $e->getMessage() ?: 'Internal server error'], 500);
        }
    }

    private function createConsignment(array $body): Response
    {
        $code = $this->code($body);
        $orderId = $body['order_id'] ?? null;

        // Outbound instructions are derived from the saved order, never from the client,
        // and abandoned-checkout recovery metadata is filtered out.
        $raw = is_string($orderId) ? trim((string) DB::table('orders')->where('id', $orderId)->value('notes')) : '';
        $note = $raw;
        if (str_starts_with($raw, '{')) {
            $p = json_decode($raw, true);
            if (is_array($p) && ! array_is_list($p) && (array_key_exists('cart_data', $p) || ($p['source'] ?? null) === 'abandoned_checkout')) {
                $note = is_string($p['customer_note'] ?? null) ? trim($p['customer_note']) : '';
            }
        }
        $note = mb_substr($note, 0, 500);
        $body['special_instruction'] = $note !== '' ? $note : null;
        // Cash the rider collects = order total minus an advance the customer already paid (from the saved order).
        $saved = is_string($orderId) ? DB::table('orders')->where('id', $orderId)->first(['total', 'advance_payment_status', 'advance_payment_amount']) : null;
        if ($saved) {
            $advance = $saved->advance_payment_status === 'paid' ? (float) $saved->advance_payment_amount : 0.0;
            $amount = round(max(0.0, (float) $saved->total - $advance), 2);
            $body['amount_to_collect'] = floor($amount) == $amount ? (int) $amount : $amount;
        }

        $courier = DB::table('couriers')->where('code', strtolower($code))->where('is_active', 1)->first();
        if (! $courier) {
            return $this->json(['error' => "Courier $code not found or inactive"], 404);
        }
        $config = ['api_key' => $courier->api_key, 'api_secret' => $courier->api_secret];
        $result = match (strtolower($code)) {
            'pathao' => CourierApi::createPathao($config, $body),
            'steadfast' => CourierApi::createSteadfast($config, $body),
            'redx' => CourierApi::createRedx($config, $body),
            default => null,
        };
        if ($result === null) {
            return $this->json(['error' => "Unsupported courier: $code"], 400);
        }

        try {
            Rows::update('orders', ['id' => $orderId], ['courier_id' => $courier->id, 'consignment_id' => $result['consignment_id'],
                'tracking_code' => $result['tracking_code'], 'status' => 'shipped']);
        } catch (\Throwable $e) {
            Log::error('COURIER_E02', ['error' => $e->getMessage()]); // the parcel is booked; report it anyway
        }

        return $this->json(['success' => true, 'consignment_id' => $result['consignment_id'],
            'tracking_code' => $result['tracking_code'], 'courier' => $code]);
    }

    private function track(array $body): Response
    {
        $code = $this->code($body);
        $courier = DB::table('couriers')->where('code', strtolower($code))->first();
        if (! $courier) {
            return $this->json(['error' => "Courier $code not found"], 404);
        }
        $config = ['api_key' => $courier->api_key, 'api_secret' => $courier->api_secret];
        $consignmentId = $body['consignment_id'] ?? null;
        $trackingCode = $body['tracking_code'] ?? null;
        $id = (string) ($consignmentId ?: ($trackingCode ?: ''));
        $result = match (strtolower($code)) {
            'pathao' => CourierApi::trackPathao($config, $id),
            'steadfast' => CourierApi::trackSteadfast($config, $id, $trackingCode ?: null),
            'redx' => CourierApi::trackRedx($config, $id),
            default => null,
        };
        if ($result === null) {
            return $this->json(['error' => "Unsupported courier: $code"], 400);
        }

        return $this->json(['success' => true, 'status' => $result['status'], 'details' => $result['details'], 'courier' => $code]);
    }

    private function body(Request $request): array
    {
        $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);

        return is_array($b) ? $b : [];
    }

    private function code(array $body): string
    {
        $c = $body['courier_code'] ?? null;
        if (! is_string($c)) {
            throw new \RuntimeException("Cannot read properties of undefined (reading 'toLowerCase')");
        }

        return $c;
    }
}
