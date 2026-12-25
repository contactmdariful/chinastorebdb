<?php

namespace App\Functions;

use App\Models\User;
use App\Support\Auth\GoTrue;
use App\Support\Auth\PasswordCheck;
use App\Support\Db\Rows;
use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use App\Support\Sms\SmsText;
use App\Support\WhatsApp\WhatsApp;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Port of supabase/functions/customer-auth: customer accounts by phone (OTP sign-in, password, profile,
 * the account created after checkout). Same actions, answers and limits, with three live bugs fixed:
 *  - OTPs are stored in the real customer_otps columns (otp / is_used). The Deno code wrote otp_code /
 *    verified / attempts, which do not exist, so no OTP could ever be verified. Attempts per OTP are
 *    counted in the cache (5 max), keeping the table identical to the live schema.
 *  - Signing in with an OTP no longer replaces the customer's password with a random one.
 *  - auto-register links an order's customer record only when its phone is the caller's phone (on the
 *    live site any customer record could be linked to any phone's account and then read via get-profile).
 */
final class CustomerAuth extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $body = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $body = is_array($body) ? $body : [];

            return match ($body['action'] ?? null) {
                'send-otp' => $this->sendOtp($body),
                'verify-otp' => $this->verifyOtp($body, $request),
                'set-password' => $this->setPassword($body, $request),
                'reset-password' => $this->resetPassword($body),
                'get-profile' => $this->getProfile($request),
                'update-profile' => $this->updateProfile($body, $request),
                'change-password' => $this->changePassword($body, $request),
                'verify-checkout-otp' => $this->verifyCheckoutOtp($body),
                'auto-register' => $this->autoRegister($body),
                'returning-prefill' => $this->returningPrefill($body, $request),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('CUSTOMER_AUTH_E08', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error', 'details' => $e->getMessage() ?: 'Unknown'], 500);
        }
    }

    // --- Returning customer -------------------------------------------------------------------------

    /**
     * Checkout: a returning customer types their number and gets their last delivery details filled in.
     * Only on a browser that already placed an order with that number (the signed zb_cid cookie set after an
     * order): otherwise anyone could type a stranger's number and read their name and address.
     */
    private function returningPrefill(array $b, Request $request): Response
    {
        $key = CustomerLookup::key($b['phone'] ?? null);
        $customerId = \App\Support\Meta\ReturningCustomer::fromRequest($request);
        if (! $key || ! $customerId) {
            return $this->json(['found' => false]);
        }
        $customer = DB::table('customers')->where('id', $customerId)->first(['phone']);
        if (! $customer || CustomerLookup::key($customer->phone) !== $key) {
            return $this->json(['found' => false]);
        }
        $last = DB::table('orders')->whereIn('customer_phone', CustomerLookup::variants($key))->where('is_deleted', 0)
            ->where('status', '!=', 'abandoned')->orderByDesc('created_at')->first(['customer_name', 'customer_address', 'shipping_zone']);
        if (! $last || trim((string) $last->customer_address) === '') {
            return $this->json(['found' => false]);
        }

        return $this->json(['found' => true, 'name' => (string) $last->customer_name, 'address' => (string) $last->customer_address,
            'shipping_zone' => (string) $last->shipping_zone]);
    }

    // --- OTP ---------------------------------------------------------------------------------------

    private function sendOtp(array $b): Response
    {
        $phone = $b['phone'] ?? null;
        if (! is_string($phone) || ! preg_match('/^(?:\+?880|0)?1[3-9]\d{8}$/', $phone)) {
            return $this->json(['error' => 'Invalid phone number'], 400);
        }
        $recent = DB::table('customer_otps')->where('phone', $phone)
            ->where('created_at', '>=', now('UTC')->subMinutes(10)->format('Y-m-d H:i:s.u'))->count();
        if ($recent >= 3) {
            return $this->json(['error' => 'Too many OTP requests. Please wait 10 minutes.'], 429);
        }
        // channel "whatsapp": the code goes to the customer's WhatsApp instead (when SMS did not arrive).
        $viaWhatsApp = ($b['channel'] ?? null) === 'whatsapp';
        if ($viaWhatsApp && ! WhatsApp::otpReady()) {
            return $this->json(['error' => 'WhatsApp code is not available right now. Please use SMS.'], 400);
        }
        $otp = (string) random_int(100000, 999999);
        DB::table('customer_otps')->insert(['id' => (string) Str::uuid(), 'phone' => $phone, 'otp' => $otp,
            'expires_at' => now('UTC')->addMinutes(5)->format('Y-m-d H:i:s.u'), 'is_used' => 0]);
        if ($viaWhatsApp) {
            $text = WhatsApp::render(WhatsApp::OTP_TEXT, ['code' => $otp, 'site_name' => 'ChinaStoreBD']);
            $r = WhatsApp::sendLogged('otp', $phone, $text, null, null, true);
            if ($r === 'not_on_whatsapp') {
                return $this->json(['error' => 'This number does not use WhatsApp. Please use SMS.'], 400);
            }

            return $this->json(['success' => true, 'sent' => $r === 'sent', 'channel' => 'whatsapp']);
        }

        $sent = $this->sendOtpSms($phone, $otp);

        // whatsapp_available only when a WhatsApp code is possible, so the page can offer "Get the code on WhatsApp".
        return $this->json(['success' => true, 'sent' => $sent] + (WhatsApp::otpReady() ? ['whatsapp_available' => true] : []));
    }

    private function sendOtpSms(string $phone, string $otp): bool
    {
        $config = OrderNotifier::setting('sms_config');
        if (! $config) {
            Log::error('CUSTOMER_AUTH_E02');

            return false;
        }
        if (empty($config['is_enabled'])) {
            Log::error('CUSTOMER_AUTH_E03');

            return false;
        }

        return BulkSmsBd::send(SmsPolicy::formatLoose($phone), SmsText::otp($otp)['text'],
            (string) ($config['api_key'] ?? ''), (string) ($config['sender_id'] ?? ''), false)['success'];
    }

    /**
     * The newest unused OTP for this phone, checked and spent. Null = OK, otherwise the error answer.
     *
     * @param  array{0: string, 1: string, 2: string}  $messages  not found, expired, too many attempts
     */
    private function consumeOtp(mixed $phone, mixed $otp, array $messages): ?Response
    {
        $row = DB::table('customer_otps')->where('phone', $phone)->where('is_used', 0)->orderByDesc('created_at')->first();
        if (! $row) {
            return $this->json(['error' => $messages[0]], 400);
        }
        if (\Illuminate\Support\Carbon::parse($row->expires_at, 'UTC')->isPast()) {
            return $this->json(['error' => $messages[1]], 400);
        }
        $key = 'customer-otp-attempts:'.$row->id;
        $attempts = (int) Cache::get($key, 0);
        if ($attempts >= 5) {
            return $this->json(['error' => $messages[2]], 400);
        }
        Cache::put($key, $attempts + 1, now()->addMinutes(15));
        if (! is_string($otp) || ! hash_equals($row->otp, $otp)) {
            return $this->json(['error' => 'Invalid OTP'], 400);
        }
        DB::table('customer_otps')->where('id', $row->id)->update(['is_used' => 1]);

        return null;
    }

    private const OTP_MESSAGES = ['No OTP found. Please request a new one.', 'OTP expired. Please request a new one.', 'Too many attempts. Please request a new OTP.'];

    private function verifyOtp(array $b, Request $request): Response
    {
        $phone = $b['phone'] ?? null;
        $otp = $b['otp'] ?? null;
        if (! $phone || ! $otp) {
            return $this->json(['error' => 'Phone and OTP required'], 400);
        }
        if ($error = $this->consumeOtp($phone, is_scalar($otp) ? (string) $otp : null, self::OTP_MESSAGES)) {
            return $error;
        }
        $user = self::findUser((string) $phone);
        if ($user) {
            $needsPassword = empty($user->user_metadata['password_set']);
        } else {
            $user = self::createCustomerUser((string) $phone);
            $needsPassword = true;
            Rows::update('customers', fn ($q) => $q->where('phone', $phone)->whereNull('auth_user_id'), ['auth_user_id' => $user->id]);
        }
        $user->forceFill(['last_sign_in_at' => now()])->save();

        return $this->json(['success' => true, 'session' => GoTrue::newSession($user, $request->userAgent(), $this->clientIp($request)),
            'needs_password_setup' => $needsPassword, 'user_id' => $user->id]);
    }

    private function verifyCheckoutOtp(array $b): Response
    {
        $phone = $b['phone'] ?? null;
        $otp = $b['otp'] ?? null;
        if (! $phone || ! $otp) {
            return $this->json(['error' => 'Phone and OTP required'], 400);
        }

        return $this->consumeOtp($phone, is_scalar($otp) ? (string) $otp : null, self::OTP_MESSAGES) ?? $this->json(['success' => true]);
    }

    // --- passwords ---------------------------------------------------------------------------------

    private function setPassword(array $b, Request $request): Response
    {
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Unauthorized'], 401);
        }
        $password = $b['password'] ?? null;
        if (! is_string($password) || mb_strlen($password) < 6) {
            return $this->json(['error' => 'Password must be at least 6 characters'], 400);
        }
        self::savePassword($user, $password);

        return $this->json(['success' => true]);
    }

    private function resetPassword(array $b): Response
    {
        $phone = $b['phone'] ?? null;
        $otp = $b['otp'] ?? null;
        $new = $b['new_password'] ?? null;
        if (! $phone || ! $otp || ! $new) {
            return $this->json(['error' => 'Phone, OTP and new password required'], 400);
        }
        if (! is_string($new) || mb_strlen($new) < 6) {
            return $this->json(['error' => 'Password must be at least 6 characters'], 400);
        }
        if ($error = $this->consumeOtp($phone, is_scalar($otp) ? (string) $otp : null, ['No OTP found. Please request a new one.', 'OTP expired.', 'Too many attempts.'])) {
            return $error;
        }
        $user = self::findUser((string) $phone);
        if (! $user) {
            return $this->json(['error' => 'No account found for this phone number'], 404);
        }
        self::savePassword($user, $new);

        return $this->json(['success' => true]);
    }

    private function changePassword(array $b, Request $request): Response
    {
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Unauthorized'], 401);
        }
        $current = $b['current_password'] ?? null;
        $new = $b['new_password'] ?? null;
        if (! $current || ! $new) {
            return $this->json(['error' => 'Current and new password required'], 400);
        }
        if (! is_string($new) || mb_strlen($new) < 6) {
            return $this->json(['error' => 'New password must be at least 6 characters'], 400);
        }
        if (! is_string($current) || ! PasswordCheck::verify($user, $current)) {
            return $this->json(['error' => 'Current password is incorrect'], 400);
        }
        self::savePassword($user, $new);

        return $this->json(['success' => true]);
    }

    // --- profile -----------------------------------------------------------------------------------

    private function getProfile(Request $request): Response
    {
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Unauthorized'], 401);
        }
        $c = DB::table('customers')->where('auth_user_id', $user->id)->orderBy('created_at')
            ->first(['id', 'name', 'phone', 'email', 'address', 'city', 'area']);

        return $this->json(['success' => true, 'profile' => $c]);
    }

    private function updateProfile(array $b, Request $request): Response
    {
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Unauthorized'], 401);
        }
        $trim = fn (string $s, int $max) => mb_substr(trim($s), 0, $max);
        $u = [];
        if (is_string($b['name'] ?? null) && mb_strlen(trim($b['name'])) >= 2) {
            $u['name'] = $trim($b['name'], 100);
        }
        foreach (['email' => 255, 'address' => 500, 'city' => 100, 'area' => 100] as $k => $max) {
            if (is_string($b[$k] ?? null)) {
                $u[$k] = $trim($b[$k], $max);
            }
        }
        if ($u === []) {
            return $this->json(['error' => 'No valid fields to update'], 400);
        }
        Rows::update('customers', ['auth_user_id' => $user->id], $u);

        return $this->json(['success' => true]);
    }

    // --- checkout ----------------------------------------------------------------------------------

    private function autoRegister(array $b): Response
    {
        $phone = $b['phone'] ?? null;
        if (! $phone) {
            return $this->json(['error' => 'Phone required'], 400);
        }
        $phone = (string) $phone;
        $customerId = $b['customer_id'] ?? null;
        $user = self::findUser($phone);
        $existing = $user !== null;
        if (! $user) {
            $user = self::createCustomerUser($phone);
        }
        if (is_string($customerId) && $customerId !== '') {
            // Only the checkout's own customer record (same phone, not yet linked) joins this account.
            $c = DB::table('customers')->where('id', $customerId)->first(['phone', 'auth_user_id']);
            if ($c && $c->auth_user_id === null && self::bdDigits((string) $c->phone) === self::bdDigits($phone)) {
                Rows::update('customers', fn ($q) => $q->where('id', $customerId)->whereNull('auth_user_id'), ['auth_user_id' => $user->id]);
            }
        }

        return $this->json(['success' => true, 'user_id' => $user->id, 'existing' => $existing]);
    }

    // --- accounts ----------------------------------------------------------------------------------

    /** phoneToEmail(): <digits>@customer.local, exactly as the live accounts were created. */
    public static function email(string $phone): string
    {
        return preg_replace('/\D/', '', $phone).'@customer.local';
    }

    private static function findUser(string $phone): ?User
    {
        return User::whereRaw('lower(email) = ?', [strtolower(self::email($phone))])->first();
    }

    private static function createCustomerUser(string $phone): User
    {
        try {
            $u = new User;
            $u->forceFill(['email' => self::email($phone), 'password' => Hash::make(Str::uuid()->toString()),
                'email_verified_at' => now(), 'user_metadata' => ['phone' => $phone, 'password_set' => false]])->save();

            return $u;
        } catch (\Illuminate\Database\QueryException $e) {
            // Created a moment ago by a parallel checkout: reuse it.
            if (($e->errorInfo[1] ?? null) === 1062 && ($found = self::findUser($phone))) {
                return $found;
            }
            Log::error('CUSTOMER_AUTH_E05');
            throw $e;
        }
    }

    private static function savePassword(User $user, string $password): void
    {
        $user->forceFill(['password' => Hash::make($password),
            'user_metadata' => array_merge($user->user_metadata ?? [], ['password_set' => true])])->save();
    }

    /** 01XXXXXXXXX / 8801XXXXXXXXX / +880… → 1XXXXXXXXX for comparing phones. */
    private static function bdDigits(string $phone): string
    {
        $d = preg_replace('/\D/', '', $phone);

        return preg_replace('/^(?:880|0)/', '', $d);
    }
}
