<?php

namespace App\Support\Mail;

use App\Support\Orders\OrderTriggers;
use App\Support\WhatsApp\WhatsApp;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * The shop's own e-mail: SMTP settings from the admin (password encrypted, never sent back to the browser), a queue
 * the scheduler sends from a few at a time with a daily limit and retries, and a log of every message.
 * Nothing here ever throws into an order or sign-in flow.
 */
final class SiteMail
{
    public const MAX_ATTEMPTS = 3;

    /** Automatic mails: key => [label, to staff?, on by default, subject, default text]. */
    public const EVENTS = [
        'admin_new_order' => ['New order (to staff)', true, false, 'New order #{{order_number}} — ৳{{total}}',
            "New order #{{order_number}}\n\nName: {{full_name}}\nPhone: {{phone_local}}\nAddress: {{address}}\n\nCourier rating: {{courier_rating}}\n\nProducts:\n{{items_priced}}\n\nDelivery: ৳{{shipping}}\nTotal: ৳{{total}}\n\n{{admin_url}}"],
        'admin_incomplete' => ['Incomplete order (to staff)', true, false, 'Incomplete order — {{full_name}} {{phone_local}}',
            "Someone left checkout.\n\nName: {{full_name}}\nPhone: {{phone_local}}\nAddress: {{address}}\n\nCourier rating: {{courier_rating}}\n\nProducts:\n{{items_priced}}\nTotal: ৳{{total}}\n\nCall to confirm: {{admin_url}}"],
        'order_pending' => ['Order received (to customer)', false, false, 'We received your order #{{order_number}}',
            "আসসালামু আলাইকুম {{name}},\n\nআপনার অর্ডার #{{order_number}} আমরা পেয়েছি।\n\n{{items_priced}}\n\nডেলিভারি: ৳{{shipping}}\nমোট: ৳{{total}}\n\nশীঘ্রই কল করে কনফার্ম করা হবে।\n\n— {{site_name}}"],
        'order_confirmed' => ['Order confirmed (to customer)', false, false, 'Your order #{{order_number}} is confirmed',
            "{{name}}, আপনার অর্ডার #{{order_number}} কনফার্ম হয়েছে।\n\nপার্সেল পাঠানো হলে ট্র্যাকিং লিংক জানিয়ে দেবো।\n\n— {{site_name}}"],
        'order_shipped' => ['Order shipped (to customer)', false, false, 'Your order #{{order_number}} is on its way',
            "{{name}}, আপনার অর্ডার #{{order_number}} কুরিয়ারে পাঠানো হয়েছে।\n\nট্র্যাকিং কোড: {{tracking_code}}\n{{tracking_link}}\n\nডেলিভারির সময় ফোন চালু রাখবেন।\n\n— {{site_name}}"],
        'order_delivered' => ['Order delivered (to customer)', false, false, 'Your order #{{order_number}} was delivered',
            "{{name}}, আপনার অর্ডার #{{order_number}} ডেলিভারি হয়েছে। কেনাকাটার জন্য ধন্যবাদ!\n\n— {{site_name}}"],
        'order_cancelled' => ['Order cancelled (to customer)', false, false, 'Your order #{{order_number}} was cancelled',
            "{{name}}, আপনার অর্ডার #{{order_number}} বাতিল করা হয়েছে। কোনো প্রশ্ন থাকলে এই ইমেইলের উত্তর দিন।\n\n— {{site_name}}"],
    ];

    // ---------------- settings ----------------

    private static function get(string $key): ?string
    {
        $v = DB::table('mail_settings')->where('key', $key)->value('value');

        return is_string($v) && $v !== '' ? $v : null;
    }

    private static function put(string $key, ?string $value): void
    {
        DB::table('mail_settings')->updateOrInsert(['key' => $key], ['value' => $value, 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);
    }

    /** The settings as the admin page sees them. The password is never included: only whether one is saved. */
    public static function config(): array
    {
        $saved = json_decode((string) self::get('config'), true);
        $saved = is_array($saved) ? $saved : [];
        $events = [];
        foreach (self::EVENTS as $key => [$label, $staff, $on, $subject, $body]) {
            $s = is_array($saved['events'][$key] ?? null) ? $saved['events'][$key] : [];
            $events[$key] = ['label' => $label, 'to_staff' => $staff, 'on' => (bool) ($s['on'] ?? $on),
                'subject' => is_string($s['subject'] ?? null) && trim($s['subject']) !== '' ? $s['subject'] : $subject,
                'body' => is_string($s['body'] ?? null) && trim($s['body']) !== '' ? $s['body'] : $body,
                'default_subject' => $subject, 'default_body' => $body];
        }
        $alerts = array_values(array_filter(is_array($saved['alert_emails'] ?? null) ? $saved['alert_emails'] : [], 'is_string'));

        return [
            'enabled' => ($saved['enabled'] ?? false) === true,
            'host' => (string) ($saved['host'] ?? ''),
            'port' => max(1, min(65535, (int) ($saved['port'] ?? 587))),
            'encryption' => ($saved['encryption'] ?? 'tls') === 'ssl' ? 'ssl' : 'tls',
            'username' => (string) ($saved['username'] ?? ''),
            'has_password' => self::get('password_enc') !== null,
            'from_address' => (string) ($saved['from_address'] ?? ''),
            'from_name' => (string) ($saved['from_name'] ?? 'ChinaStoreBD'),
            'reply_to' => (string) ($saved['reply_to'] ?? ''),
            'daily_limit' => max(1, min(2000, (int) ($saved['daily_limit'] ?? 200))),
            'alert_emails' => $alerts,
            'events' => $events,
        ];
    }

    /** Saves what the admin page sends (known fields only, checked). A password is only changed when one is sent. */
    public static function saveConfig(array $in): array
    {
        $cur = self::config();
        $str = fn ($v, int $max) => mb_substr(trim((string) $v), 0, $max);
        $host = $str($in['host'] ?? $cur['host'], 190);
        if ($host !== '' && ! preg_match('/^[A-Za-z0-9]([A-Za-z0-9.\-]*[A-Za-z0-9])?$/', $host)) {
            throw new \InvalidArgumentException('The SMTP host should look like mail.example.com');
        }
        $from = $str($in['from_address'] ?? $cur['from_address'], 190);
        $reply = $str($in['reply_to'] ?? $cur['reply_to'], 190);
        foreach (['From address' => $from, 'Reply-to address' => $reply] as $label => $v) {
            if ($v !== '' && ! filter_var($v, FILTER_VALIDATE_EMAIL)) {
                throw new \InvalidArgumentException("$label is not a valid e-mail address");
            }
        }
        $alerts = [];
        foreach (is_array($in['alert_emails'] ?? null) ? $in['alert_emails'] : $cur['alert_emails'] as $e) {
            $e = strtolower(trim((string) $e));
            if ($e === '') {
                continue;
            }
            if (! filter_var($e, FILTER_VALIDATE_EMAIL)) {
                throw new \InvalidArgumentException("\"$e\" is not a valid e-mail address");
            }
            $alerts[$e] = $e;
        }
        $events = [];
        foreach (self::EVENTS as $key => $_) {
            $s = is_array($in['events'][$key] ?? null) ? $in['events'][$key] : [];
            $events[$key] = ['on' => (bool) ($s['on'] ?? $cur['events'][$key]['on']),
                'subject' => mb_substr(trim(str_replace(["\r", "\n"], ' ', (string) ($s['subject'] ?? $cur['events'][$key]['subject']))), 0, 200),
                'body' => mb_substr((string) ($s['body'] ?? $cur['events'][$key]['body']), 0, 5000)];
        }
        $data = [
            'enabled' => (bool) ($in['enabled'] ?? $cur['enabled']), 'host' => $host,
            'port' => max(1, min(65535, (int) ($in['port'] ?? $cur['port']))),
            'encryption' => ($in['encryption'] ?? $cur['encryption']) === 'ssl' ? 'ssl' : 'tls',
            'username' => $str($in['username'] ?? $cur['username'], 190), 'from_address' => $from,
            'from_name' => $str($in['from_name'] ?? $cur['from_name'], 80), 'reply_to' => $reply,
            'daily_limit' => max(1, min(2000, (int) ($in['daily_limit'] ?? $cur['daily_limit']))),
            'alert_emails' => array_slice(array_values($alerts), 0, 10), 'events' => $events,
        ];
        if ($data['enabled'] && ($data['host'] === '' || $data['from_address'] === '')) {
            throw new \InvalidArgumentException('Fill in the SMTP host and the From address before turning e-mail on');
        }
        self::put('config', json_encode($data, JSON_UNESCAPED_UNICODE));
        if (array_key_exists('password', $in) && is_string($in['password'])) {
            $p = $in['password'];
            if (strlen($p) > 300) {
                throw new \InvalidArgumentException('That password is too long');
            }
            self::put('password_enc', $p === '' ? null : Crypt::encryptString($p));
        }
        if (($in['clear_password'] ?? false) === true) {
            self::put('password_enc', null);
        }

        return self::config();
    }

    private static function password(): ?string
    {
        $enc = self::get('password_enc');
        if (! $enc) {
            return null;
        }
        try {
            return Crypt::decryptString($enc);
        } catch (\Throwable) {
            return null;
        }
    }

    /** True when e-mail is on and the connection details are filled in. */
    public static function ready(?array $cfg = null): bool
    {
        $cfg ??= self::config();

        return $cfg['enabled'] && $cfg['host'] !== '' && $cfg['from_address'] !== '';
    }

    public static function render(string $text, array $vars): string
    {
        return WhatsApp::render($text, $vars);
    }

    // ---------------- sending ----------------

    /** Sends one message now through the saved SMTP account. Returns null on success, else a safe error text. */
    public static function sendNow(string $to, string $subject, string $body, ?array $cfg = null): ?string
    {
        $cfg ??= self::config();
        $pass = self::password();
        try {
            $mailer = Mail::build([
                'transport' => 'smtp', 'host' => $cfg['host'], 'port' => $cfg['port'],
                'scheme' => $cfg['encryption'] === 'ssl' ? 'smtps' : 'smtp',
                'username' => $cfg['username'] !== '' ? $cfg['username'] : null, 'password' => $pass, 'timeout' => 15,
                'local_domain' => parse_url((string) config('app.url'), PHP_URL_HOST) ?: null,
            ]);
            $mailer->raw($body, function ($m) use ($cfg, $to, $subject) {
                $m->from($cfg['from_address'], $cfg['from_name'] !== '' ? $cfg['from_name'] : null)->to($to)->subject($subject);
                if ($cfg['reply_to'] !== '') {
                    $m->replyTo($cfg['reply_to']);
                }
            });

            return null;
        } catch (\Throwable $e) {
            return self::safeError($e->getMessage(), $pass, $cfg['username']);
        }
    }

    /** The error text with the password and the username removed, short enough to show and store. */
    public static function safeError(string $msg, ?string $pass, string $user = ''): string
    {
        foreach (array_filter([$pass, $user], fn ($s) => is_string($s) && strlen($s) >= 3) as $secret) {
            $msg = str_replace($secret, '***', $msg);
        }
        $msg = trim(preg_replace('/\s+/', ' ', $msg));

        return mb_substr($msg !== '' ? $msg : 'Could not send', 0, 240);
    }

    public static function sentToday(): int
    {
        return DB::table('mail_messages')->where('status', 'sent')->where('sent_at', '>=', now('Asia/Dhaka')->startOfDay()->utc())->count();
    }

    /** Queues one mail (once per event key). Never throws. */
    public static function queue(string $kind, string $eventKey, string $to, string $subject, string $body, ?string $orderId = null): bool
    {
        try {
            $to = strtolower(trim($to));
            if (! filter_var($to, FILTER_VALIDATE_EMAIL) || trim($body) === '') {
                return false;
            }

            return (bool) DB::table('mail_messages')->insertOrIgnore(['id' => (string) Str::uuid(), 'event_key' => mb_substr($eventKey, 0, 191),
                'kind' => $kind, 'order_id' => $orderId, 'to_email' => mb_substr($to, 0, 190), 'subject' => mb_substr($subject, 0, 255),
                'body' => mb_substr($body, 0, 20000), 'next_attempt_at' => now(), 'created_at' => now()]);
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    /** Sends a few queued mails (called every minute). Admin alerts first. Returns how many went out. */
    public static function dispatchDue(int $limit = 10): int
    {
        $cfg = self::config();
        if (! self::ready($cfg)) {
            return 0;
        }
        DB::table('mail_messages')->where('status', 'queued')->where('created_at', '<', now()->subDay())->update(['status' => 'expired']);
        DB::table('mail_messages')->where('status', 'sending')->where('next_attempt_at', '<', now()->subMinutes(10))->update(['status' => 'failed', 'last_error' => 'interrupted']);
        $room = min($limit, max(0, $cfg['daily_limit'] - self::sentToday()));
        if ($room < 1) {
            return 0;
        }
        $due = DB::table('mail_messages')->where('status', 'queued')->where('next_attempt_at', '<=', now())
            ->orderByRaw("CASE WHEN kind LIKE 'admin%' THEN 0 ELSE 1 END")->orderBy('next_attempt_at')->limit($room)->get();
        $sent = 0;
        foreach ($due as $m) {
            if (! DB::table('mail_messages')->where('id', $m->id)->where('status', 'queued')->update(['status' => 'sending', 'next_attempt_at' => now()])) {
                continue;
            }
            $err = self::sendNow($m->to_email, $m->subject, $m->body, $cfg);
            $row = DB::table('mail_messages')->where('id', $m->id);
            $n = $m->attempts + 1;
            if ($err === null) {
                $row->update(['status' => 'sent', 'attempts' => $n, 'sent_at' => now(), 'last_error' => null]);
                $sent++;
                self::orderEvent($m, true, null);
            } else {
                $final = $n >= self::MAX_ATTEMPTS;
                $row->update(['status' => $final ? 'failed' : 'queued', 'attempts' => $n, 'last_error' => $err, 'next_attempt_at' => now()->addMinutes(5 * $n)]);
                if ($final) {
                    self::orderEvent($m, false, $err);
                }
            }
        }

        return $sent;
    }

    private static function orderEvent(object $m, bool $ok, ?string $err): void
    {
        if (! $m->order_id || str_starts_with((string) $m->kind, 'admin')) {
            return;
        }
        try {
            OrderTriggers::event($m->order_id, 'email_sent', 'email', null, ($ok ? 'Sent: ' : 'Failed: ').$m->subject, 'system', null, ['ok' => $ok, 'error' => $err]);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /** Re-queues a failed or expired message once more (an admin pressed Retry). */
    public static function retry(string $id): bool
    {
        return DB::table('mail_messages')->where('id', $id)->whereIn('status', ['failed', 'expired'])
            ->update(['status' => 'queued', 'attempts' => 0, 'last_error' => null, 'next_attempt_at' => now(), 'created_at' => now()]) > 0;
    }

    // ---------------- order mails ----------------

    /** Called next to the WhatsApp copy with the same input: queues the staff alert / customer mail for a status change. */
    public static function notifyOrder(mixed $input, bool $internal): void
    {
        try {
            $cfg = self::config();
            if (! self::ready($cfg) || ! is_array($input) || ! is_string($input['new_status'] ?? null)) {
                return;
            }
            $status = $input['new_status'];
            $id = is_string($input['order_id'] ?? null) && preg_match('/^[0-9a-f-]{36}$/i', $input['order_id']) ? strtolower($input['order_id']) : null;
            $number = is_string($input['order_number'] ?? null) ? $input['order_number'] : null;
            if (! $id && ! $number) {
                return;
            }
            $q = DB::table('orders');
            $id ? $q->where('id', $id) : $q->where('order_number', $number);
            $found = $q->limit(2)->get();
            if ($found->count() !== 1 || (int) $found[0]->is_deleted || $found[0]->status !== $status) {
                return;
            }
            $order = $found[0];
            $tracking = is_string($input['tracking_code'] ?? null) && $input['tracking_code'] !== '' ? $input['tracking_code'] : $order->tracking_code;
            $vars = \App\Support\WhatsApp\WhatsAppOrders::vars($order, $tracking);
            if ($status === 'abandoned') {
                if ($internal && \App\Support\Sms\SmsPolicy::incompleteAlertEligible($order)) {
                    self::toStaff('admin_incomplete', $cfg, $order, $vars);
                }

                return;
            }
            if ($status === 'pending' && $internal && ($input['order_created'] ?? null) === true) {
                self::toStaff('admin_new_order', $cfg, $order, $vars);
            }
            $key = 'order_'.$status;
            $email = strtolower(trim((string) ($order->customer_id ? DB::table('customers')->where('id', $order->customer_id)->value('email') : '')));
            if (isset($cfg['events'][$key]) && ! $cfg['events'][$key]['to_staff'] && $cfg['events'][$key]['on'] && filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $e = $cfg['events'][$key];
                self::queue($key, "order:{$order->id}:$status", $email, self::render($e['subject'], $vars), self::render($e['body'], $vars), $order->id);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    private static function toStaff(string $key, array $cfg, object $order, array $vars): void
    {
        $e = $cfg['events'][$key];
        if (! $e['on'] || $cfg['alert_emails'] === []) {
            return;
        }
        $vars += \App\Support\WhatsApp\WhatsAppOrders::adminVars($order);
        foreach ($cfg['alert_emails'] as $to) {
            self::queue($key, "order:{$order->id}:$key:$to", $to, self::render($e['subject'], $vars), self::render($e['body'], $vars), $order->id);
        }
    }

    // ---------------- deliverability ----------------

    /**
     * What the sending domain's DNS says about SPF, DKIM and DMARC, so the admin can see why mail lands in spam.
     * DKIM lives under a selector only the mail provider knows, so a handful of common ones are tried.
     */
    public static function dnsCheck(string $domain): array
    {
        $txt = function (string $host): array {
            $out = [];
            foreach (@dns_get_record($host, DNS_TXT) ?: [] as $r) {
                $out[] = (string) ($r['txt'] ?? implode('', $r['entries'] ?? []));
            }

            return $out;
        };
        $spf = array_values(array_filter($txt($domain), fn ($t) => str_starts_with(strtolower($t), 'v=spf1')));
        $dmarc = array_values(array_filter($txt('_dmarc.'.$domain), fn ($t) => str_starts_with(strtolower($t), 'v=dmarc1')));
        $dkim = null;
        foreach (['default', 'mail', 'selector1', 'selector2', 'google', 'k1', 's1', 'dkim', 'zoho', 'mandrill'] as $sel) {
            $r = array_filter($txt("$sel._domainkey.$domain"), fn ($t) => stripos($t, 'p=') !== false);
            if ($r) {
                $dkim = $sel;
                break;
            }
        }
        $policy = $dmarc && preg_match('/p=(\w+)/i', $dmarc[0], $m) ? strtolower($m[1]) : null;

        return [
            'domain' => $domain,
            'spf' => ['ok' => count($spf) === 1, 'record' => $spf[0] ?? null,
                'hint' => count($spf) === 0 ? 'No SPF record. Add a TXT record on the domain that lists your mail provider (your provider shows the exact text).' : (count($spf) > 1 ? 'More than one SPF record: keep only one, otherwise receivers ignore both.' : 'Found.')],
            'dkim' => ['ok' => $dkim !== null, 'selector' => $dkim,
                'hint' => $dkim ? "Found (selector \"$dkim\")." : 'Not found under the common selector names. If your provider uses another selector, check it in their panel; it must be published as a TXT record.'],
            'dmarc' => ['ok' => $dmarc !== [], 'record' => $dmarc[0] ?? null, 'policy' => $policy,
                'hint' => $dmarc === [] ? 'No DMARC record. Start with: v=DMARC1; p=none; rua=mailto:you@yourdomain' : ($policy === 'none' ? 'Found (monitoring only). Move to quarantine once SPF and DKIM pass.' : 'Found.')],
        ];
    }
}
