<?php

namespace App\Console\Commands;

use App\Support\Courier\CourierApi;
use App\Support\Courier\CourierHistory;
use App\Support\Meta\MetaCapi;
use App\Support\Sms\BulkSmsBd;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Talks to the real outside services from this server with the live settings, without touching
 * customers or ad data: SMS balance (+ one test SMS to --sms-to), Steadfast balance + status of one
 * existing parcel, a fraud check for --phone, and one Meta CAPI event that only shows under Test
 * Events (--meta-test-code). Live settings are read from Supabase (read-only) and put into this
 * database inside a transaction that is always rolled back.
 */
class CheckServices extends Command
{
    protected $signature = 'zabely:check-services
        {--sms-to= : Phone that receives one test SMS (the owner\'s)}
        {--phone= : Phone for the fraud check}
        {--meta-test-code= : Test event code from Events Manager → Test events}
        {--local : Use the settings stored on this server (default: the old Supabase settings)}';

    protected $description = 'Check SMS, Steadfast, fraud check and Meta CAPI against the real services (no customer or ad data)';

    private int $failed = 0;

    public function handle(): int
    {
        if ($this->option('local')) {
            $settings = DB::table('site_settings')->whereIn('key', ['sms_config', 'meta_tracking_config', 'meta_tracking_secrets', 'fraud_check_config'])
                ->pluck('value', 'key')->map(fn ($v) => (string) $v)->all();
            $this->line('this server\'s settings: '.implode(', ', array_keys($settings)));
            DB::beginTransaction(); // fraud check caches a row; nothing is kept
            try {
                $this->sms(json_decode($settings['sms_config'] ?? '{}', true) ?: []);
                $this->steadfast(DB::table('couriers')->whereRaw('lower(code) = ?', ['steadfast'])->first(), DB::connection());
                $this->fraud();
                $this->meta();
            } finally {
                DB::rollBack();
            }
            $this->line($this->failed ? "RESULT: {$this->failed} check(s) failed" : 'RESULT: all checks passed');

            return $this->failed ? self::FAILURE : self::SUCCESS;
        }
        $src = DB::connection('supabase');
        $keys = ['sms_config', 'meta_tracking_config', 'meta_tracking_secrets', 'fraud_check_config'];
        $settings = $src->table('site_settings')->whereIn('key', $keys)->get(['key', 'value'])
            ->mapWithKeys(fn ($r) => [$r->key => is_string($r->value) ? $r->value : json_encode($r->value)])->all();
        $couriers = $src->table('couriers')->get(['id', 'code', 'api_key', 'api_secret', 'is_active']);
        $this->line('live settings read: '.implode(', ', array_keys($settings)).'; couriers: '.$couriers->pluck('code')->implode(', '));

        DB::beginTransaction();
        try {
            foreach ($settings as $k => $v) {
                DB::table('site_settings')->updateOrInsert(['key' => $k], ['value' => $v] + (DB::table('site_settings')->where('key', $k)->exists() ? [] : ['id' => (string) Str::uuid()]));
            }
            foreach ($couriers as $c) {
                DB::table('couriers')->where('id', $c->id)->update(['api_key' => $c->api_key, 'api_secret' => $c->api_secret, 'is_active' => (int) (bool) $c->is_active]);
            }
            $this->sms(json_decode($settings['sms_config'] ?? '{}', true) ?: []);
            $this->steadfast($couriers->first(fn ($c) => strtolower((string) $c->code) === 'steadfast'), $src);
            $this->fraud();
            $this->meta();
        } finally {
            DB::rollBack();
        }
        $this->line($this->failed ? "RESULT: {$this->failed} check(s) failed" : 'RESULT: all checks passed');

        return $this->failed ? self::FAILURE : self::SUCCESS;
    }

    private function ok(string $what, bool $good, string $detail): void
    {
        $this->line(($good ? 'PASS ' : 'FAIL ').str_pad($what, 22).' '.Str::limit($detail, 300));
        $this->failed += $good ? 0 : 1;
    }

    private function sms(array $cfg): void
    {
        if (empty($cfg['api_key']) || empty($cfg['sender_id'])) {
            $this->ok('sms settings', false, 'api_key or sender_id missing in live sms_config');

            return;
        }
        $this->ok('sms settings', true, 'enabled='.json_encode($cfg['is_enabled'] ?? null).' sender_id='.$cfg['sender_id']);
        $r = Http::timeout(20)->get('https://bulksmsbd.net/api/getBalanceApi', ['api_key' => $cfg['api_key']]);
        $this->ok('sms balance', $r->successful() && str_contains(strtolower($r->body()), 'balance'), 'HTTP '.$r->status().' '.$r->body());
        if ($to = $this->option('sms-to')) {
            $phone = '88'.substr(preg_replace('/\D/', '', $to), -11);
            $res = BulkSmsBd::send($phone, 'ChinaStoreBD নতুন সার্ভার থেকে টেস্ট SMS। এটি শুধু পরীক্ষার জন্য।', (string) $cfg['api_key'], (string) $cfg['sender_id']);
            $this->ok('sms test send', $res['success'], json_encode($res['response'] ?? $res['error'] ?? null, JSON_UNESCAPED_UNICODE));
        }
    }

    private function steadfast(?object $c, $src): void
    {
        if (! $c || ! $c->api_key || ! $c->api_secret) {
            $this->ok('steadfast keys', false, 'no Steadfast row with keys in live couriers');

            return;
        }
        $h = ['Api-Key' => $c->api_key, 'Secret-Key' => $c->api_secret];
        $r = Http::timeout(20)->withHeaders($h)->get(CourierApi::STEADFAST.'/get_balance');
        $this->ok('steadfast balance', $r->successful() && isset($r->json()['current_balance']), 'HTTP '.$r->status().' '.$r->body());
        $o = $src->table('orders')->where('courier_id', $c->id)->whereNotNull('consignment_id')->orderByDesc('created_at')->first(['order_number', 'consignment_id', 'tracking_code', 'status']);
        if ($o) {
            try {
                $t = CourierApi::trackSteadfast(['api_key' => $c->api_key, 'api_secret' => $c->api_secret], (string) $o->consignment_id, $o->tracking_code ?: null);
                $this->ok('steadfast tracking', $t['status'] !== 'unknown', "order #{$o->order_number} ({$o->status}) → courier says {$t['status']}");
            } catch (\Throwable $e) {
                $this->ok('steadfast tracking', false, $e->getMessage());
            }
        }
    }

    private function fraud(): void
    {
        if (! $phone = $this->option('phone')) {
            return;
        }
        [$status, $body] = CourierHistory::handle(['phone' => $phone, 'skipCache' => true]);
        $this->ok('fraud check', $status === 200 && ! empty($body['success']), json_encode($body, JSON_UNESCAPED_UNICODE));
    }

    private function meta(): void
    {
        if (! $code = $this->option('meta-test-code')) {
            return;
        }
        $body = ['event_name' => 'PageView', 'event_id' => 'server-check-'.Str::random(10), 'event_time' => time(),
            'event_source_url' => 'https://chinastorebdb.com/', 'client_user_agent' => 'ChinaStoreBD server check'];
        [$status, $res] = MetaCapi::send($body, '203.0.113.10', 'ChinaStoreBD server check', null, $code);
        $this->ok('meta capi (test)', $status === 200 && ! empty($res['success']), json_encode($res, JSON_UNESCAPED_UNICODE));
    }
}
