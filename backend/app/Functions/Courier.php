<?php

namespace App\Functions;

use App\Support\Courier\Drivers\Driver;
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
                return $this->areas($request);
            }
            if ($action === 'test' && $request->isMethod('POST')) {
                return $this->test($this->body($request));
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
        $driver = Driver::for($code, $courier);
        if ($driver === null) {
            return $this->json(['error' => "Unsupported courier: $code"], 400);
        }
        $items = is_string($orderId) ? DB::table('order_items')->where('order_id', $orderId)->get(['product_name', 'quantity']) : collect();
        $body['order_number'] = is_string($orderId) ? DB::table('orders')->where('id', $orderId)->value('order_number') : null;
        $body['quantity'] = max(1, (int) $items->sum('quantity'));
        $body['description'] = mb_substr($items->map(fn ($i) => $i->product_name.' x'.$i->quantity)->implode(', '), 0, 250) ?: 'ChinaStoreBD Items';
        $body['location'] = is_array($body['location'] ?? null) ? $body['location'] : [];
        $body['order_id'] = $orderId;
        foreach (['recipient_name', 'recipient_phone', 'recipient_address', 'amount_to_collect'] as $k) {
            $body[$k] ??= null;
        }
        // Steadfast shows the invoice on its panel: send our order number (not the internal id). A re-booking of the
        // same order gets a suffix because the courier refuses a repeated invoice.
        $invoice = null;
        if (is_string($orderId) && strtolower($code) === 'steadfast') {
            $row = DB::table('orders')->where('id', $orderId)->first(['order_number', 'courier_invoice', 'consignment_id']);
            $invoice = preg_replace('/[^A-Za-z0-9_\-]/', '', (string) ($row->order_number ?? '')) ?: null;
            if ($invoice !== null && ($row->courier_invoice !== null || $row->consignment_id !== null)) {
                $invoice .= '-'.substr((string) time(), -5);
            }
            $body['invoice_ref'] = $invoice;
        }
        $result = $driver->create($body);

        try {
            $changes = ['courier_id' => $courier->id, 'consignment_id' => $result['consignment_id'],
                'tracking_code' => $result['tracking_code'], 'status' => 'shipped', 'courier_invoice' => $invoice];
            if (isset($result['delivery_fee'])) {
                $changes['courier_charge'] = $result['delivery_fee'];
                $changes['courier_charge_source'] = 'webhook';
            }
            Rows::update('orders', ['id' => $orderId], $changes);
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
        $driver = Driver::for($code, $courier);
        if ($driver === null) {
            return $this->json(['error' => "Unsupported courier: $code"], 400);
        }
        $consignmentId = (string) (($body['consignment_id'] ?? null) ?: (($body['tracking_code'] ?? null) ?: ''));
        $tracking = (string) ($body['tracking_code'] ?? '');
        $order = DB::table('orders')->where('courier_id', $courier->id)->where('consignment_id', $consignmentId)->first(['id', 'order_number']);
        $result = $driver->status(['id' => $order->id ?? $consignmentId, 'order_number' => $order->order_number ?? null,
            'consignment_id' => $consignmentId, 'tracking_code' => $tracking ?: null]);

        return $this->json(['success' => true, 'status' => $result['status'], 'details' => $result['details'], 'courier' => $code]);
    }

    /** Delivery places for the booking screen (?courier=&level=&city_id=…). */
    private function areas(Request $request): Response
    {
        $code = $request->query('courier');
        if (! is_string($code) || $code === '') {
            return $this->json(['error' => 'Courier code required'], 400);
        }
        $courier = DB::table('couriers')->where('code', strtolower($code))->where('is_active', 1)->first();
        if (! $courier) {
            return $this->json(['error' => "Courier $code not found or inactive"], 404);
        }
        $params = array_filter($request->query(), 'is_string');
        $areas = Driver::for($code, $courier)?->locations((string) ($params['level'] ?? ''), $params) ?? [];

        return $this->json(['success' => true, 'areas' => $areas]);
    }

    /** Checks credentials typed in the settings form (saved or not) and returns the pickup stores. */
    private function test(array $body): Response
    {
        $driver = Driver::for($this->code($body), (object) [
            'api_key' => is_string($body['api_key'] ?? null) ? $body['api_key'] : null,
            'api_secret' => is_string($body['api_secret'] ?? null) ? $body['api_secret'] : null,
            'settings' => is_array($body['settings'] ?? null) ? $body['settings'] : [],
        ]);
        if ($driver === null) {
            return $this->json(['success' => false, 'error' => 'Unsupported courier'], 400);
        }
        try {
            $driver->ready();

            return $this->json(['success' => true, 'stores' => $driver->test()]);
        } catch (\Throwable $e) {
            return $this->json(['success' => false, 'error' => $e->getMessage()]);
        }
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
