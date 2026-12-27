<?php

namespace App\Support\Recovery;

use App\Support\Db\Rows;
use App\Support\Rest\Hooks\OrderTriggers;
use App\Support\Sms\BulkSmsBd;
use App\Support\Sms\OrderNotifier;
use App\Support\Sms\SmsPolicy;
use App\Support\WhatsApp\WhatsApp;
use App\Support\WhatsApp\WhatsAppOrders;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Incomplete-order recovery: a customer who typed a phone number at checkout and left gets a short WhatsApp and/or SMS
 * reminder, spaced out (steps). Everything is off until the owner switches it on. A step is skipped for good when the
 * customer has ordered since, staff already called or noted the order, the number is blocked or has a very poor courier
 * record, or the same number was already messaged for another cart in the last days. Nothing is sent at night.
 */
final class Recovery
{
    public const SETTING = 'recovery_config';

    /** step key => [label, channel, delay minutes, on by default, default text] */
    public const STEPS = [
        'wa1' => ['First reminder (WhatsApp)', 'whatsapp', 10, true,
            "{{name}}, আপনার কার্টে ছিল:\n{{items}}\nমোট: ৳{{total}}\n\nঅর্ডারটি শেষ করতে চাইলে এখানে দেখুন: {{product_link}}\nসাহায্য লাগলে এই নাম্বারে মেসেজ করুন।\n\n— {{site_name}}"],
        'sms1' => ['Second reminder (SMS)', 'sms', 120, false,
            '{{name}}, আপনার অর্ডারটি অসম্পূর্ণ আছে। শেষ করতে: {{product_link}} — {{site_name}}'],
        'wa2' => ['Next-day reminder (WhatsApp)', 'whatsapp', 1440, false,
            "{{name}}, গতকালের অর্ডারটি এখনও বাকি আছে। 😊\n{{items}}\nমোট: ৳{{total}}\n\nশেষ করতে: {{product_link}}\n\n— {{site_name}}"],
    ];

    public static function config(): array
    {
        $saved = json_decode((string) DB::table('site_settings')->where('key', self::SETTING)->value('value'), true);
        $saved = is_array($saved) ? $saved : [];
        $steps = [];
        foreach (self::STEPS as $key => [$label, $channel, $delay, $on, $body]) {
            $s = is_array($saved['steps'][$key] ?? null) ? $saved['steps'][$key] : [];
            $text = is_string($s['body'] ?? null) && trim($s['body']) !== '' ? $s['body'] : $body;
            $steps[$key] = ['label' => $label, 'channel' => $channel, 'on' => (bool) ($s['on'] ?? $on), 'body' => $text, 'default_body' => $body,
                'delay_minutes' => max(10, min(4320, (int) ($s['delay_minutes'] ?? $delay)))];
        }

        return [
            'enabled' => ($saved['enabled'] ?? false) === true,
            'quiet_from' => max(0, min(23, (int) ($saved['quiet_from'] ?? 22))),
            'quiet_to' => max(0, min(23, (int) ($saved['quiet_to'] ?? 9))),
            'max_age_hours' => max(1, min(72, (int) ($saved['max_age_hours'] ?? 48))),
            'cooldown_days' => max(0, min(60, (int) ($saved['cooldown_days'] ?? 7))),
            'max_risk' => max(0, min(100, (int) ($saved['max_risk'] ?? 70))),
            'sms_daily_limit' => max(0, min(1000, (int) ($saved['sms_daily_limit'] ?? 100))),
            'steps' => $steps,
        ];
    }

    public static function saveConfig(array $in): array
    {
        $cur = self::config();
        $steps = [];
        foreach (self::STEPS as $key => $_) {
            $e = is_array($in['steps'][$key] ?? null) ? $in['steps'][$key] : [];
            $body = is_string($e['body'] ?? null) ? trim(str_replace("\r\n", "\n", $e['body'])) : $cur['steps'][$key]['body'];
            if (mb_strlen($body) > 1000) {
                throw new \InvalidArgumentException('A message text is too long (1000 characters at most)');
            }
            $steps[$key] = ['on' => array_key_exists('on', $e) ? $e['on'] === true : $cur['steps'][$key]['on'],
                'body' => $body === '' ? $cur['steps'][$key]['default_body'] : $body,
                'delay_minutes' => max(10, min(4320, (int) ($e['delay_minutes'] ?? $cur['steps'][$key]['delay_minutes'])))];
        }
        $num = fn (string $k, int $lo, int $hi) => max($lo, min($hi, (int) ($in[$k] ?? $cur[$k])));
        $value = ['enabled' => array_key_exists('enabled', $in) ? $in['enabled'] === true : $cur['enabled'],
            'quiet_from' => $num('quiet_from', 0, 23), 'quiet_to' => $num('quiet_to', 0, 23), 'max_age_hours' => $num('max_age_hours', 1, 72),
            'cooldown_days' => $num('cooldown_days', 0, 60), 'max_risk' => $num('max_risk', 0, 100), 'sms_daily_limit' => $num('sms_daily_limit', 0, 1000),
            'steps' => $steps];
        $json = json_encode($value, JSON_UNESCAPED_UNICODE);
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        if (! DB::table('site_settings')->where('key', self::SETTING)->update(['value' => $json, 'updated_at' => $now])
            && ! DB::table('site_settings')->where('key', self::SETTING)->exists()) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => self::SETTING, 'value' => $json, 'updated_at' => $now]);
        }

        return self::config();
    }

    /** Is this Dhaka hour inside the quiet window (which may wrap midnight, e.g. 22 → 9)? */
    public static function quiet(int $hour, int $from, int $to): bool
    {
        if ($from === $to) {
            return false;
        }

        return $from < $to ? ($hour >= $from && $hour < $to) : ($hour >= $from || $hour < $to);
    }

    /** Scheduler, every minute: sends the steps that are due. Returns how many messages were queued or sent. */
    public static function sweep(int $limit = 40): int
    {
        try {
            $cfg = self::config();
            if (! $cfg['enabled']) {
                return 0;
            }
            self::reconcile();
            if (self::quiet((int) now('Asia/Dhaka')->format('G'), $cfg['quiet_from'], $cfg['quiet_to'])) {
                return 0;
            }
            $steps = array_filter($cfg['steps'], fn ($s) => $s['on']);
            if ($steps === []) {
                return 0;
            }
            uasort($steps, fn ($a, $b) => $a['delay_minutes'] <=> $b['delay_minutes']);
            $first = min(array_column($steps, 'delay_minutes'));
            $now = now('UTC');
            $orders = DB::table('orders')->where('status', 'abandoned')->where('is_deleted', 0)
                ->where('created_at', '<=', $now->copy()->subMinutes($first)->format('Y-m-d H:i:s.u'))
                ->where('created_at', '>=', $now->copy()->subHours($cfg['max_age_hours'])->format('Y-m-d H:i:s.u'))
                ->whereNull('first_contact_at')->whereNull('follow_up_at')
                ->where(fn ($q) => $q->whereNull('call_status')->orWhereIn('call_status', ['', 'none']))
                ->orderBy('created_at')->limit(300)->get();
            $done = 0;
            foreach ($orders as $order) {
                if ($done >= $limit) {
                    break;
                }
                $age = $now->diffInMinutes(\Carbon\CarbonImmutable::parse($order->created_at, 'UTC'), true);
                $taken = DB::table('recovery_messages')->where('order_id', $order->id)->pluck('step_key')->all();
                foreach ($steps as $key => $step) {
                    if (in_array($key, $taken, true) || $age < $step['delay_minutes']) {
                        continue;
                    }
                    $done += self::sendStep($order, $key, $step, $cfg) ? 1 : 0;
                    break; // one message per order per run
                }
            }

            return $done;
        } catch (\Throwable $e) {
            report($e);

            return 0;
        }
    }

    /** Why this order must not get a (further) message, or null when it may. */
    public static function skipReason(object $order, array $cfg, bool $firstStep): ?string
    {
        $phone = WhatsApp::normalize((string) $order->customer_phone);
        if (! $phone) {
            return 'bad_phone';
        }
        if (DB::table('blocked_entries')->where('type', 'phone')->whereIn('value', [$phone, (string) $order->customer_phone])->exists()
            || DB::table('customers')->where('phone', $order->customer_phone)->where('is_blocked', 1)->exists()) {
            return 'blocked';
        }
        if ((int) $order->risk_score > $cfg['max_risk']) {
            return 'risky';
        }
        // The customer ordered after leaving this cart.
        if (DB::table('orders')->where('customer_phone', $order->customer_phone)->where('is_deleted', 0)->where('status', '!=', 'abandoned')
            ->where('created_at', '>=', $order->created_at)->exists()) {
            return 'ordered';
        }
        if ($firstStep && $cfg['cooldown_days'] > 0 && DB::table('recovery_messages')->where('phone', $phone)->where('order_id', '!=', $order->id)
            ->where('created_at', '>=', now('UTC')->subDays($cfg['cooldown_days'])->format('Y-m-d H:i:s.u'))->exists()) {
            return 'cooldown';
        }

        return null;
    }

    private static function sendStep(object $order, string $key, array $step, array $cfg): bool
    {
        $phone = WhatsApp::normalize((string) $order->customer_phone);
        $firstStep = ! DB::table('recovery_messages')->where('order_id', $order->id)->exists();
        $why = self::skipReason($order, $cfg, $firstStep);
        $channel = $step['channel'];
        if ($why === null && $channel === 'whatsapp' && ! WhatsApp::config()['enabled']) {
            return false; // not an order problem: try again once WhatsApp is on
        }
        $sms = $channel === 'sms' ? OrderNotifier::setting('sms_config') : null;
        if ($why === null && $channel === 'sms') {
            if (! $sms || empty($sms['is_enabled']) || empty($sms['api_key']) || empty($sms['sender_id'])) {
                return false;
            }
            $today = DB::table('recovery_messages')->where('channel', 'sms')->where('status', 'sent')
                ->where('created_at', '>=', now('Asia/Dhaka')->startOfDay()->utc()->format('Y-m-d H:i:s.u'))->count();
            if ($today >= $cfg['sms_daily_limit']) {
                return false;
            }
        }
        // Claim the step first: whoever inserts the row sends it.
        $row = ['id' => (string) Str::uuid(), 'order_id' => $order->id, 'step_key' => $key, 'channel' => $channel, 'phone' => $phone ?: mb_substr((string) $order->customer_phone, 0, 20),
            'status' => $why ? 'skipped' : 'sending', 'detail' => $why, 'created_at' => now('UTC')->format('Y-m-d H:i:s.u')];
        if (! DB::table('recovery_messages')->insertOrIgnore($row)) {
            return false;
        }
        if ($why) {
            // Skipped for good: the other steps of this order are skipped for the same reason.
            foreach (self::STEPS as $k => $_) {
                if ($k !== $key && $cfg['steps'][$k]['on']) {
                    DB::table('recovery_messages')->insertOrIgnore(['id' => (string) Str::uuid()] + array_merge($row, ['step_key' => $k, 'channel' => $cfg['steps'][$k]['channel']]));
                }
            }

            return false;
        }
        $text = WhatsApp::render($step['body'], self::vars($order));
        if ($channel === 'whatsapp') {
            $ok = WhatsApp::queue('recovery', "recovery:{$order->id}:$key", (string) $phone, $text, $order->id);
            DB::table('recovery_messages')->where('id', $row['id'])->update(['status' => $ok ? 'queued' : 'failed', 'detail' => $ok ? null : 'not queued']);
        } else {
            $r = BulkSmsBd::send((string) $phone, $text, (string) $sms['api_key'], (string) $sms['sender_id']);
            DB::table('recovery_messages')->where('id', $row['id'])->update(['status' => $r['success'] ? 'sent' : 'failed', 'detail' => $r['success'] ? null : mb_substr((string) ($r['error'] ?? 'failed'), 0, 250)]);
            try {
                Rows::insert('sms_logs', ['order_id' => $order->id, 'order_number' => null, 'phone' => $phone, 'phone_number' => $phone, 'message' => $text,
                    'status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => $r['response'], 'error_message' => ($r['error'] ?? null) ?: null,
                    'sent_at' => $r['success'] ? now('UTC')->format('Y-m-d H:i:s.u') : null, 'type' => 'recovery', 'sms_type' => 'recovery']);
            } catch (\Throwable $e) {
                report($e);
            }
            $ok = $r['success'];
        }
        try {
            OrderTriggers::event($order->id, 'recovery_sent', 'recovery', null, ($channel === 'sms' ? 'SMS' : 'WhatsApp').' · '.$step['label'], 'system', null, ['step' => $key, 'ok' => $ok]);
        } catch (\Throwable $e) {
            report($e);
        }

        return $ok;
    }

    /** The queued WhatsApp rows take the final state of their message (sent / no WhatsApp / failed / expired). */
    private static function reconcile(): void
    {
        $rows = DB::table('recovery_messages')->where('channel', 'whatsapp')->where('status', 'queued')
            ->where('created_at', '>=', now('UTC')->subDays(4)->format('Y-m-d H:i:s.u'))->limit(200)->get(['id', 'order_id', 'step_key']);
        foreach ($rows as $r) {
            $st = DB::table('whatsapp_messages')->where('event_key', "recovery:{$r->order_id}:{$r->step_key}")->value('status');
            if (in_array($st, ['sent', 'failed', 'no_whatsapp', 'expired'], true)) {
                DB::table('recovery_messages')->where('id', $r->id)->update(['status' => $st === 'sent' ? 'sent' : 'failed', 'detail' => $st === 'sent' ? null : $st]);
            }
        }
    }

    /** Template variables: the order's own (name, items, total, ...) plus a link to the first product in the cart. */
    public static function vars(object $order): array
    {
        $vars = WhatsAppOrders::vars($order);
        $site = rtrim((string) (config('app.url') ?: 'https://zabely.com'), '/');
        $link = $site;
        $cart = json_decode((string) ($order->notes ?? ''), true)['cart_data'] ?? [];
        $pid = is_array($cart) && isset($cart[0]['productId']) ? (string) $cart[0]['productId'] : null;
        if ($pid && ($slug = DB::table('products')->where('id', $pid)->value('slug'))) {
            $link = $site.'/product/'.$slug;
        }

        return ['product_link' => $link] + $vars;
    }
}
