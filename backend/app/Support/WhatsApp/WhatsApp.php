<?php

namespace App\Support\WhatsApp;

use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * WhatsApp messages through the shop's own linked WhatsApp number.
 *
 * The WhatsApp session lives in a small Node.js process (whatsapp/connector.mjs, bundled to
 * backend/whatsapp/dist) reached over a unix socket with a secret token. This class owns the settings,
 * the message texts, the queue (whatsapp_messages) and keeping that process alive. Every automatic message
 * is queued and sent by the scheduler a few at a time, with pauses and a daily limit, so the number is not
 * flagged as spam. Nothing here ever throws into an order, SMS or sign-in flow.
 */
final class WhatsApp
{
    public const MAX_ATTEMPTS = 4;

    public const SETTING = 'whatsapp_config';

    /** Automatic messages: key => [label, group, on by default, default text]. */
    public const EVENTS = [
        'admin_new_order' => ['New order (to admin numbers)', 'admin', true,
            "🛒 নতুন অর্ডার #{{order_number}}\n\n👤 নাম: {{full_name}}\n📞 মোবাইল: {{phone_local}}\n📍 ঠিকানা: {{address}}\n\n📊 কুরিয়ার রেটিং: {{courier_rating}}\n{{previous_orders}}\n\n📦 প্রোডাক্ট:\n{{items_priced}}\n\n🚚 ডেলিভারি চার্জ: ৳{{shipping}}\n💰 মোট বিল: ৳{{total}}\n\n🔗 {{admin_url}}"],
        'admin_incomplete' => ['Incomplete order (to admin numbers)', 'admin', true,
            "⚠️ অসম্পূর্ণ অর্ডার (চেকআউট শেষ করেনি)\n\n👤 নাম: {{full_name}}\n📞 মোবাইল: {{phone_local}}\n📍 ঠিকানা: {{address}}\n\n📊 কুরিয়ার রেটিং: {{courier_rating}}\n{{previous_orders}}\n\n📦 প্রোডাক্ট:\n{{items_priced}}\n\n💰 মোট বিল: ৳{{total}}\n\nকল করে অর্ডারটি নিশ্চিত করুন।\n🔗 {{admin_url}}"],
        'order_pending' => ['Order received (to customer)', 'customer', false,
            "আসসালামু আলাইকুম {{name}},\n\nআপনার অর্ডার #{{order_number}} আমরা পেয়েছি। ✅\n{{items}}\nমোট: ৳{{total}}\n\nশীঘ্রই কল করে কনফার্ম করা হবে।\n\n— {{site_name}}"],
        'order_confirmed' => ['Order confirmed (to customer)', 'customer', false,
            "{{name}}, আপনার অর্ডার #{{order_number}} কনফার্ম হয়েছে। 🎉\n\nপার্সেল পাঠানো হলে ট্র্যাকিং লিংক জানিয়ে দেবো।\n\n— {{site_name}}"],
        'order_shipped' => ['Order shipped + tracking (to customer)', 'customer', false,
            "{{name}}, আপনার অর্ডার #{{order_number}} কুরিয়ারে পাঠানো হয়েছে। 🚚\n\nট্র্যাকিং কোড: {{tracking_code}}\n{{tracking_link}}\n\nডেলিভারির সময় ফোন চালু রাখবেন।\n\n— {{site_name}}"],
        'order_delivered' => ['Order delivered (to customer)', 'customer', false,
            "{{name}}, আপনার অর্ডার #{{order_number}} ডেলিভারি হয়েছে। কেনাকাটার জন্য ধন্যবাদ! ❤️\n\n— {{site_name}}"],
        'order_cancelled' => ['Order cancelled (to customer)', 'customer', false,
            "{{name}}, আপনার অর্ডার #{{order_number}} বাতিল করা হয়েছে। কোনো প্রশ্ন থাকলে এই নাম্বারে মেসেজ করুন।\n\n— {{site_name}}"],
        'order_returned' => ['Order returned (to customer)', 'customer', false,
            "{{name}}, আপনার অর্ডার #{{order_number}} ফেরত এসেছে। কোনো প্রশ্ন থাকলে এই নাম্বারে মেসেজ করুন।\n\n— {{site_name}}"],
    ];

    /** Earlier default texts: a saved copy of one of these was never edited, so it takes the new default. */
    private const OLD_DEFAULTS = [
        'admin_new_order' => ["🛒 নতুন অর্ডার #{{order_number}}\n\nনাম: {{name}}\nফোন: {{phone}}\nঠিকানা: {{address}}\n{{items}}\nমোট: ৳{{total}}\n\n{{admin_url}}"],
        'admin_incomplete' => ["⚠️ অসম্পূর্ণ অর্ডার #{{order_number}}\n\nনাম: {{name}}\nফোন: {{phone}}\n{{items}}\nমোট: ৳{{total}}\n\nকল করে অর্ডারটি নিশ্চিত করুন।\n{{admin_url}}"],
    ];

    public const OTP_TEXT = "{{code}} আপনার {{site_name}} লগইন কোড। ৫ মিনিট পর্যন্ত কাজ করবে। কাউকে এই কোড দেবেন না।";

    public static function config(): array
    {
        $saved = json_decode((string) DB::table('site_settings')->where('key', self::SETTING)->value('value'), true);
        $saved = is_array($saved) ? $saved : [];
        $events = [];
        foreach (self::EVENTS as $key => [$label, $group, $on, $body]) {
            $s = is_array($saved['events'][$key] ?? null) ? $saved['events'][$key] : [];
            $text = is_string($s['body'] ?? null) && trim($s['body']) !== '' ? $s['body'] : $body;
            if (in_array(trim($text), self::OLD_DEFAULTS[$key] ?? [], true)) {
                $text = $body; // never edited by hand: follows the current default text
            }
            $events[$key] = ['label' => $label, 'group' => $group, 'on' => (bool) ($s['on'] ?? $on), 'body' => $text, 'default_body' => $body];
        }
        $phones = array_values(array_filter(is_array($saved['admin_phones'] ?? null) ? $saved['admin_phones'] : [], 'is_string'));

        return [
            'enabled' => ($saved['enabled'] ?? false) === true,
            'otp_enabled' => ($saved['otp_enabled'] ?? true) !== false,
            'daily_limit' => max(1, min(1000, (int) ($saved['daily_limit'] ?? 300))),
            'admin_phones' => $phones,
            'events' => $events,
        ];
    }

    /** Saves what the admin page sends (only known fields, checked). */
    public static function saveConfig(array $in): array
    {
        $cur = self::config();
        $events = [];
        foreach (self::EVENTS as $key => $_) {
            $e = is_array($in['events'][$key] ?? null) ? $in['events'][$key] : [];
            $body = is_string($e['body'] ?? null) ? trim(str_replace("\r\n", "\n", $e['body'])) : $cur['events'][$key]['body'];
            if (mb_strlen($body) > 2000) {
                throw new \InvalidArgumentException('A message text is too long (2000 characters at most)');
            }
            $events[$key] = ['on' => array_key_exists('on', $e) ? $e['on'] === true : $cur['events'][$key]['on'],
                'body' => $body === '' ? $cur['events'][$key]['default_body'] : $body];
        }
        $phones = [];
        foreach (is_array($in['admin_phones'] ?? null) ? $in['admin_phones'] : $cur['admin_phones'] as $p) {
            if (! is_string($p) || trim($p) === '') {
                continue;
            }
            if (! self::normalize($p)) {
                throw new \InvalidArgumentException("Admin number $p is not a valid Bangladesh mobile number");
            }
            $phones[] = trim($p);
        }
        $value = [
            'enabled' => array_key_exists('enabled', $in) ? $in['enabled'] === true : $cur['enabled'],
            'otp_enabled' => array_key_exists('otp_enabled', $in) ? $in['otp_enabled'] === true : $cur['otp_enabled'],
            'daily_limit' => max(1, min(1000, (int) ($in['daily_limit'] ?? $cur['daily_limit']))),
            'admin_phones' => array_values(array_unique(array_slice($phones, 0, 10))),
            'events' => $events,
        ];
        $json = json_encode($value, JSON_UNESCAPED_UNICODE);
        $updated = DB::table('site_settings')->where('key', self::SETTING)->update(['value' => $json, 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        if (! $updated && ! DB::table('site_settings')->where('key', self::SETTING)->exists()) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => self::SETTING, 'value' => $json, 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
        }
        Cache::forget('whatsapp:otp-ready');

        return self::config();
    }

    /** 01XXXXXXXXX / +8801XXXXXXXXX (Bangla digits too) → 8801XXXXXXXXX, or null. */
    public static function normalize(?string $phone): ?string
    {
        try {
            return $phone ? SmsPolicy::normalizePhone($phone) : null;
        } catch (\InvalidArgumentException) {
            return null;
        }
    }

    public static function render(string $text, array $vars): string
    {
        $out = preg_replace_callback('/\{\{\s*([a-z_]+)\s*\}\}/', fn ($m) => (string) ($vars[$m[1]] ?? ''), $text);
        // A variable with no value leaves an empty line or a dangling label: tidy blank runs.
        $out = preg_replace("/\n{3,}/", "\n\n", (string) $out);

        return trim((string) $out);
    }

    // ---------------- the connector ----------------

    public static function dir(): string
    {
        return (string) (config('services.whatsapp.dir') ?: storage_path('app/private/whatsapp'));
    }

    private static function token(): string
    {
        $dir = self::dir();
        if (! is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        $file = $dir.'/token';
        if (! is_file($file)) {
            $h = @fopen($file, 'x'); // only one process may create it
            if ($h) {
                @chmod($file, 0600);
                fwrite($h, Str::random(64));
                fclose($h);
            }
        }

        return trim((string) @file_get_contents($file));
    }

    /** One request to the connector. Null when it is not running or does not answer. */
    public static function call(string $method, string $path, array $data = [], int $timeout = 8): ?array
    {
        try {
            $req = Http::withOptions(['curl' => [CURLOPT_UNIX_SOCKET_PATH => self::dir().'/wa.sock']])
                ->withHeaders(['X-Token' => self::token()])->connectTimeout(3)->timeout($timeout);
            $r = $method === 'GET' ? $req->get('http://localhost'.$path) : $req->post('http://localhost'.$path, $data ?: new \stdClass);

            return $r->successful() ? $r->json() : null;
        } catch (\Throwable) {
            return null;
        }
    }

    public static function status(): array
    {
        $s = self::call('GET', '/status', [], 4);

        return $s ? ['running' => true, 'state' => (string) ($s['state'] ?? 'idle'), 'qr' => $s['qr'] ?? null, 'phone' => $s['phone'] ?? null, 'build' => $s['build'] ?? null]
            : ['running' => false, 'state' => 'offline', 'qr' => null, 'phone' => null, 'build' => null];
    }

    /**
     * Sends right now. Returns 'sent', 'not_on_whatsapp', 'not_connected' or 'send_failed'.
     * A timeout after the request left counts as send_failed (it may or may not have gone out).
     */
    public static function sendNow(string $phone, string $text): string
    {
        $to = self::normalize($phone);
        if (! $to) {
            return 'not_on_whatsapp';
        }
        $r = self::call('POST', '/send', ['to' => $to, 'text' => mb_substr($text, 0, 4000)], 30);
        if (! $r) {
            return 'not_connected';
        }
        if (! empty($r['ok'])) {
            return 'sent';
        }
        $e = (string) ($r['error'] ?? '');

        return in_array($e, ['not_on_whatsapp', 'not_connected'], true) ? $e : 'send_failed';
    }

    /** Queues one message (once per event key). Never throws. */
    public static function queue(string $kind, string $eventKey, string $phone, string $body, ?string $orderId = null): bool
    {
        try {
            $to = self::normalize($phone);
            if (! $to || trim($body) === '') {
                return false;
            }

            return (bool) DB::table('whatsapp_messages')->insertOrIgnore(['id' => (string) Str::uuid(), 'event_key' => mb_substr($eventKey, 0, 191),
                'kind' => $kind, 'order_id' => $orderId, 'phone' => $to, 'body' => mb_substr($body, 0, 4000),
                'next_attempt_at' => now(), 'created_at' => now()]);
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    /** Sends now (an admin is waiting) and keeps a log row. Returns the sendNow() result. */
    public static function sendLogged(string $kind, string $phone, string $body, ?string $orderId, ?string $by, bool $hideBody = false): string
    {
        $to = self::normalize($phone);
        if (! $to) {
            return 'not_on_whatsapp';
        }
        if (self::sentToday() >= self::config()['daily_limit']) {
            return 'daily_limit';
        }
        $r = self::sendNow($to, $body);
        try {
            DB::table('whatsapp_messages')->insert(['id' => (string) Str::uuid(), 'event_key' => $kind.':'.Str::uuid(), 'kind' => $kind, 'order_id' => $orderId,
                'phone' => $to, 'body' => $hideBody ? '(hidden)' : mb_substr($body, 0, 4000), 'sent_by' => $by,
                'status' => match ($r) { 'sent' => 'sent', 'not_on_whatsapp' => 'no_whatsapp', default => 'failed' },
                'attempts' => 1, 'last_error' => $r === 'sent' ? null : $r, 'sent_at' => $r === 'sent' ? now() : null,
                'next_attempt_at' => now(), 'created_at' => now()]);
        } catch (\Throwable $e) {
            report($e);
        }

        return $r;
    }

    public static function sentToday(): int
    {
        return DB::table('whatsapp_messages')->where('status', 'sent')->where('sent_at', '>=', now('Asia/Dhaka')->startOfDay()->utc())->count();
    }

    /** Admin alert numbers: the WhatsApp list, or the admin SMS numbers when that list is empty. */
    public static function adminPhones(): array
    {
        $list = self::config()['admin_phones'];
        if ($list === []) {
            $sms = OrderNotifier::setting('admin_notification_config') ?? [];
            $list = is_array($sms['phones'] ?? null) ? array_filter($sms['phones'], 'is_string') : [];
        }

        return array_values(array_unique(array_filter(array_map([self::class, 'normalize'], $list))));
    }

    /** Is a WhatsApp login code possible right now? (switched on and connected; cached briefly) */
    public static function otpReady(): bool
    {
        $cfg = self::config();
        if (! $cfg['enabled'] || ! $cfg['otp_enabled']) {
            return false;
        }

        return Cache::remember('whatsapp:otp-ready', 60, fn () => self::status()['state'] === 'connected');
    }

    /** Scheduler, every minute: sends a few queued messages, spaced out. */
    public static function dispatchDue(int $limit = 5, int $pauseSeconds = 3): int
    {
        $cfg = self::config();
        if (! $cfg['enabled']) {
            return 0;
        }
        // Too old to still be useful, or interrupted mid-send (never resend those: they may have arrived).
        DB::table('whatsapp_messages')->where('status', 'queued')->where('created_at', '<', now()->subDay())->update(['status' => 'expired']);
        DB::table('whatsapp_messages')->where('status', 'sending')->where('next_attempt_at', '<', now()->subMinutes(10))->update(['status' => 'failed', 'last_error' => 'interrupted']);
        $due = DB::table('whatsapp_messages')->where('status', 'queued')->where('next_attempt_at', '<=', now());
        if (! (clone $due)->exists() || self::status()['state'] !== 'connected') {
            return 0;
        }
        $room = min($limit, max(0, $cfg['daily_limit'] - self::sentToday()));
        $sent = 0;
        // Admin alerts first: they are the ones someone acts on right away.
        foreach ($due->orderByRaw("CASE WHEN kind LIKE 'admin%' THEN 0 ELSE 1 END")->orderBy('next_attempt_at')->limit($room)->get() as $i => $m) {
            if (! DB::table('whatsapp_messages')->where('id', $m->id)->where('status', 'queued')->update(['status' => 'sending', 'next_attempt_at' => now()])) {
                continue;
            }
            if ($i > 0 && $pauseSeconds) {
                sleep(random_int($pauseSeconds, $pauseSeconds + 2));
            }
            $r = self::sendNow($m->phone, $m->body);
            $row = DB::table('whatsapp_messages')->where('id', $m->id);
            if ($r === 'sent') {
                $row->update(['status' => 'sent', 'attempts' => $m->attempts + 1, 'sent_at' => now(), 'last_error' => null]);
                $sent++;
            } elseif ($r === 'not_on_whatsapp') {
                $row->update(['status' => 'no_whatsapp', 'attempts' => $m->attempts + 1]);
            } elseif ($r === 'not_connected') {
                $row->update(['status' => 'queued', 'next_attempt_at' => now()->addMinutes(2)]);
                break;
            } else {
                $n = $m->attempts + 1;
                $row->update(['status' => $n >= self::MAX_ATTEMPTS ? 'failed' : 'queued', 'attempts' => $n,
                    'last_error' => 'WhatsApp did not accept the message', 'next_attempt_at' => now()->addMinutes(5 * $n)]);
            }
        }

        return $sent;
    }

    // ---------------- keeping the connector process alive ----------------

    public static function bundlePath(): string
    {
        return base_path('whatsapp/dist/connector.mjs');
    }

    public static function buildId(): string
    {
        // The release folder is part of it: each deploy is a new folder (old ones are removed later), so the
        // connector restarts from the new one; the WhatsApp session itself is kept, no new QR scan.
        return is_file(self::bundlePath()) ? substr(md5(md5_file(self::bundlePath()).'|'.base_path()), 0, 12) : 'missing';
    }

    public static function nodeBinary(): ?string
    {
        foreach (array_filter([config('services.whatsapp.node'), '/opt/alt/alt-nodejs22/root/usr/bin/node', '/opt/alt/alt-nodejs24/root/usr/bin/node',
            '/opt/alt/alt-nodejs20/root/usr/bin/node', '/usr/local/bin/node', '/usr/bin/node']) as $p) {
            if (@is_executable($p)) {
                return $p;
            }
        }

        return null;
    }

    private static function spawn(): void
    {
        $node = self::nodeBinary();
        if (! $node || self::buildId() === 'missing') {
            throw new \RuntimeException(! $node ? 'WhatsApp connector: Node.js was not found on the server.' : 'WhatsApp connector: whatsapp/dist/connector.mjs is missing.');
        }
        self::token();
        $log = self::dir().'/connector.log';
        if (is_file($log) && filesize($log) > 1_000_000) {
            @unlink($log);
        }
        exec(sprintf('setsid nohup %s --max-old-space-size=256 %s %s %s >> %s 2>&1 < /dev/null &',
            escapeshellarg($node), escapeshellarg(self::bundlePath()), escapeshellarg(self::dir()), escapeshellarg(self::buildId()), escapeshellarg($log)));
    }

    public static function requestPairing(): void
    {
        Cache::put('whatsapp:pair', true, now()->addMinutes(5));
        self::call('POST', '/connect');
    }

    public static function unlink(): void
    {
        self::call('POST', '/logout', [], 15);
        Cache::forget('whatsapp:was-connected');
        Cache::forget('whatsapp:down-since');
        Cache::forget('whatsapp:otp-ready');
    }

    /** Scheduler, every minute (CLI): start, restart after a deploy, stop when switched off, warn when down. */
    public static function watch(): string
    {
        $cfg = self::config();
        $s = self::status();
        if (! $cfg['enabled']) {
            if ($s['running']) {
                self::call('POST', '/shutdown');

                return 'stopped';
            }

            return 'off';
        }
        if (! $s['running']) {
            self::spawn();
            self::alertIfDown($s['state']);

            return 'started';
        }
        if ($s['build'] !== self::buildId() && self::buildId() !== 'missing') {
            self::call('POST', '/shutdown');
            sleep(2);
            self::spawn();

            return 'restarted';
        }
        if (Cache::pull('whatsapp:pair') && $s['state'] !== 'connected') {
            self::call('POST', '/connect');
        }
        if ($s['state'] === 'connected') {
            Cache::forever('whatsapp:was-connected', true);
            Cache::forget('whatsapp:down-since');
        } else {
            self::alertIfDown($s['state']);
        }

        return $s['state'];
    }

    /** Down for 15+ minutes after having been linked: one SMS to the first admin number, at most every 6 hours. */
    private static function alertIfDown(string $state): void
    {
        if (! Cache::get('whatsapp:was-connected')) {
            return; // never linked, or unlinked on purpose
        }
        $since = Cache::rememberForever('whatsapp:down-since', fn () => now()->timestamp);
        if (now()->timestamp - $since < 15 * 60 || ! Cache::add('whatsapp:alerted', true, now()->addHours(6))) {
            return;
        }
        Log::warning('WHATSAPP_DOWN', ['state' => $state]);
        try {
            $sms = OrderNotifier::setting('sms_config') ?? [];
            $admin = OrderNotifier::setting('admin_notification_config') ?? [];
            $to = is_array($admin['phones'] ?? null) ? (array_values(array_filter($admin['phones'], 'is_string'))[0] ?? null) : null;
            if (! empty($sms['is_enabled']) && ! empty($sms['api_key']) && ! empty($sms['sender_id']) && $to && ($n = self::normalize($to))) {
                $why = $state === 'logged_out' ? 'WhatsApp logged out. Scan the QR again' : 'WhatsApp is disconnected for 15+ min';
                BulkSmsBd::send($n, "ChinaStoreBD: $why (Admin > Settings > WhatsApp). Automatic WhatsApp messages are paused.", (string) $sms['api_key'], (string) $sms['sender_id']);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
