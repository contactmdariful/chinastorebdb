<?php

namespace App\Functions;

use App\Support\Courier\SteadfastPayments;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Accounting → "Sync from Steadfast": read new payouts now instead of waiting for the hourly run. Body: { full?: bool } */
final class CourierPayments extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        $user = $request->user();
        $acc = $user?->access();
        if (! $acc || ! ($acc->hasRole('super_admin', 'admin') || $acc->can('accounting.view'))) {
            return $this->json(['error' => 'Not allowed'], $user ? 403 : 401);
        }
        $b = json_decode($request->getContent() ?: '{}', true);

        return $this->json(SteadfastPayments::sync(is_array($b) && ! empty($b['full'])));
    }
}
