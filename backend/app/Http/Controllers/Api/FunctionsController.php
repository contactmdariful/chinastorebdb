<?php

namespace App\Http\Controllers\Api;

use App\Functions\AbandonedCheckout;
use App\Functions\BackfillStorageCache;
use App\Functions\CourierPayments;
use App\Functions\CourierStatement;
use App\Functions\CustomerAuth;
use App\Functions\CustomerPortal;
use App\Functions\GenerateProductFeed;
use App\Functions\GenerateSitemap;
use App\Functions\LandingAi;
use App\Functions\LandingPages;
use App\Functions\LowStockNotification;
use App\Functions\ManageTeam;
use App\Functions\OrderLock;
use App\Functions\OrderNotes;
use App\Functions\BackupAdmin;
use App\Functions\ProductImport;
use App\Functions\RedirectsAdmin;
use App\Functions\PurchasingAdmin;
use App\Functions\RecoveryAdmin;
use App\Functions\SiteMailAdmin;
use App\Functions\PaymentGateway;
use App\Functions\TiktokEvents;
use App\Functions\Uddoktapay;
use App\Functions\CheckCourierHistory;
use App\Functions\CheckDuplicateOrder;
use App\Functions\Courier;
use App\Functions\CourierWebhook;
use App\Functions\EdgeFunction;
use App\Functions\FbPurchaseEvent;
use App\Functions\MetaCapiFunction;
use App\Functions\OrderStatusNotification;
use App\Functions\PlaceOrder;
use App\Functions\SendSms;
use App\Functions\SyncCourierStatus;
use App\Functions\TrackOrder;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

/**
 * /functions/v1/{name}[/{subpath}] — supabase.functions.invoke(name) and the direct fetch() calls.
 * Each ported Edge Function is one class; names not ported yet answer 404 like Supabase does.
 */
class FunctionsController extends Controller
{
    /** @var array<string, class-string<EdgeFunction>> */
    public const FUNCTIONS = [
        'place-order' => PlaceOrder::class,
        'order-status-notification' => OrderStatusNotification::class,
        'send-sms' => SendSms::class,
        'abandoned-checkout' => AbandonedCheckout::class,
        'track-order' => TrackOrder::class,
        'check-duplicate-order' => CheckDuplicateOrder::class,
        'courier' => Courier::class,
        'courier-webhook' => CourierWebhook::class,
        'courier-statement' => CourierStatement::class,
        'courier-payments' => CourierPayments::class,
        'sync-courier-status' => SyncCourierStatus::class,
        'check-courier-history' => CheckCourierHistory::class,
        'meta-capi' => MetaCapiFunction::class,
        'fb-purchase-event' => FbPurchaseEvent::class,
        'customer-auth' => CustomerAuth::class,
        'customer-portal' => CustomerPortal::class,
        'landing-pages' => LandingPages::class,
        'ad-report' => \App\Functions\AdReport::class,
        'whatsapp' => \App\Functions\WhatsAppAdmin::class,
        'customer-lookup' => \App\Functions\CustomerLookup::class,
        'meta-pixel-test' => \App\Functions\MetaPixelTest::class,
        'landing-ai' => LandingAi::class,
        'manage-team' => ManageTeam::class,
        'order-lock' => OrderLock::class,
        'order-notes' => OrderNotes::class,
        'recovery' => RecoveryAdmin::class,
        'backup' => BackupAdmin::class,
        'purchasing' => PurchasingAdmin::class,
        'product-import' => ProductImport::class,
        'redirects' => RedirectsAdmin::class,
        'site-mail' => SiteMailAdmin::class,
        'uddoktapay' => Uddoktapay::class,
        'payment-gateway' => PaymentGateway::class,
        'tiktok-events' => TiktokEvents::class,
        'low-stock-notification' => LowStockNotification::class,
        'generate-sitemap' => GenerateSitemap::class,
        'generate-product-feed' => GenerateProductFeed::class,
        'backfill-storage-cache' => BackfillStorageCache::class,
    ];

    /**
     * Public endpoints: requests per minute from one IP. Generous on purpose: Bangladeshi mobile operators put many
     * phones behind one shared IPv4, so this only stops floods (bots, fake orders, SMS cost, junk Meta events).
     *
     * @var array<string, int>
     */
    public const PER_MINUTE = [
        'place-order' => 20,
        'abandoned-checkout' => 60,
        'check-duplicate-order' => 60,
        'track-order' => 30,
        'customer-auth' => 20,
        'customer-portal' => 120,
        'landing-pages' => 240,
        'ad-report' => 60,
        'whatsapp' => 60,
        'customer-lookup' => 120,
        'meta-pixel-test' => 20,
        'meta-capi' => 900,
        'payment-gateway' => 60,
        'tiktok-events' => 240,
    ];

    public function handle(Request $request, string $name, string $subpath = ''): Response
    {
        $class = self::FUNCTIONS[$name] ?? null;
        if ($class === null) {
            return response()->json(['code' => 'NOT_FOUND', 'message' => 'Requested function was not found'], 404, EdgeFunction::CORS);
        }
        $fn = app($class);
        if ($request->isMethod('OPTIONS')) {
            return response('ok', 200, $fn->cors());
        }
        if (($max = self::PER_MINUTE[$name] ?? null) !== null) {
            $key = "fn:$name:".$request->ip();
            if (RateLimiter::tooManyAttempts($key, $max)) {
                return response()->json(['error' => 'Too many requests, please try again in a minute', 'reason' => 'rate_limited'], 429,
                    $fn->cors() + ['Retry-After' => (string) max(1, RateLimiter::availableIn($key))]);
            }
            RateLimiter::hit($key, 60);
        }

        return $fn->handle($request, $subpath);
    }
}
