<?php

namespace App\Functions;

use App\Support\Sms\OrderNotifier;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/order-status-notification (admin "send status SMS"). Over HTTP only staff
 * may call it; the server's own calls (new order, delayed incomplete alert) go to OrderNotifier directly.
 */
final class OrderStatusNotification extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        try {
            $input = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return $this->json(['error' => 'Invalid JSON'], 400);
        }
        [$status, $body] = OrderNotifier::handle($input, false);

        return $this->json($body, $status);
    }
}
