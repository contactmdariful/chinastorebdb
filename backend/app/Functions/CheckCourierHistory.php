<?php

namespace App\Functions;

use App\Support\Courier\CourierHistory;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/check-courier-history (customer courier rating). Every caller in the site
 * is an admin page, so over HTTP it now requires a staff sign-in: on Supabase anyone could look up any
 * phone number's delivery record (and spend bdcourier credit). The "warmup" ping stays public.
 * place-order's rating warm-up calls CourierHistory directly.
 */
final class CheckCourierHistory extends EdgeFunction
{
    public function cors(): array
    {
        return ['Access-Control-Allow-Headers' => 'authorization, x-client-info, apikey, content-type, cache-control, pragma, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version']
            + parent::CORS;
    }

    public function handle(Request $request, string $subpath): Response
    {
        $body = json_decode($request->getContent(), true);
        $body = is_array($body) ? $body : [];
        if (($body['action'] ?? null) === 'warmup') {
            return $this->json(['ok' => true]);
        }
        if ($denied = $this->denyUnlessStaff($request)) {
            return $denied;
        }
        [$status, $out] = CourierHistory::handle($body);

        return $this->json($out, $status);
    }
}
