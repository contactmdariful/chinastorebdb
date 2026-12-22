<?php

namespace App\Functions;

use App\Support\Meta\MetaCapi;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/meta-capi — browser events (PageView, ViewContent, AddToCart, the page's fallback
 * OrderPlaced) and the admin "test event" button. The server-owned OrderPlaced is sent from
 * place-order directly (MetaCapi::send), so a signed "internal dispatch" never arrives over HTTP here.
 */
final class MetaCapiFunction extends EdgeFunction
{
    /** frontend metaPolicy BROWSER_EVENTS + the page's fallback OrderPlaced. */
    public const BROWSER_EVENTS = ['PageView', 'ViewContent', 'Search', 'AddToCart', 'InitiateCheckout', 'CheckoutFormComplete', 'LandingPageView', 'OrderPlaced', 'TimeOnPage', 'ScrollDepth', 'VideoPlay', 'VideoProgress', 'Subscribe'];

    public function handle(Request $request, string $subpath): Response
    {
        $body = json_decode($request->getContent(), true);
        if (! is_array($body) || (array_is_list($body) && $body !== [])) {
            return $this->json(['success' => false, 'skipped' => true, 'reason' => 'Unexpected end of JSON input'], 202);
        }
        // Only the events the storefront sends. A Purchase is never accepted here (staff confirmation and the server
        // send it), so nobody can post fake purchases into the dataset Meta optimizes the ads on.
        $name = $body['event_name'] ?? null;
        if (is_string($name) && $name !== '' && ! in_array($name, self::BROWSER_EVENTS, true)) {
            return $this->json(['success' => false, 'skipped' => true, 'reason' => 'Event not accepted'], 202);
        }
        if (strlen($request->getContent()) > 32768) {
            return $this->json(['success' => false, 'skipped' => true, 'reason' => 'Event too large'], 202);
        }
        if (($body['event_name'] ?? null) === 'OrderPlaced' && ! empty($body['order_dispatch_signature'])) {
            return $this->json(['error' => 'Invalid internal dispatch'], 403);
        }
        // Only the server decides who a returning buyer is (from the signed httpOnly cookie), never the page.
        unset($body['server_customer_id']);
        if ($cid = \App\Support\Meta\ReturningCustomer::fromRequest($request)) {
            $body['server_customer_id'] = $cid;
        }
        // The page's own Meta cookies come with this same-site request: they fill a missing fbc/fbp (the early page
        // script only knows the click from the URL or its own storage; the server-set or Pixel-set _fbc is here too).
        $ud = $body['user_data'] ?? [];
        if (is_array($ud) && ($ud === [] || ! array_is_list($ud))) {
            foreach (['fbc' => '_fbc', 'fbp' => '_fbp'] as $key => $cookie) {
                if (empty($ud[$key]) && ($v = \App\Support\Orders\OrderEffects::browserId($request->cookies->get($cookie)))) {
                    $ud[$key] = $v;
                }
            }
            $body['user_data'] = $ud;
        }
        // On the shared host browser events are queued (no PHP worker waits on Facebook); see MetaCapi::queue
        [$status, $out] = config('services.meta_capi_queue')
            ? MetaCapi::queue($body, $this->clientIp($request), $request->userAgent())
            : MetaCapi::send($body, $this->clientIp($request), $request->userAgent());

        return $this->json($out, $status);
    }
}
