<?php

namespace App\Console\Commands;

use App\Support\Sms\OrderNotifier;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Port of process-order-sms + claim_order_sms_jobs / finish_order_sms_job / reconcile_order_sms_schedule.
 * The delayed "incomplete order" alert queue. On Supabase a 1-minute pg_cron job existed only while work
 * was queued; here the Laravel scheduler (one cPanel cron line) runs this every minute and it returns at
 * once when nothing is due.
 */
class ProcessOrderSms extends Command
{
    protected $signature = 'zabely:process-order-sms';

    protected $description = 'Send due queued order SMS (delayed incomplete-order alerts)';

    public function handle(): int
    {
        $failures = 0;
        $jobs = self::claim();
        foreach ($jobs as $job) {
            [$status, $result] = OrderNotifier::handle(['order_id' => $job->order_id, 'new_status' => $job->order_status,
                'order_created' => (bool) $job->order_created], true);
            $failure = null;
            if ($status < 200 || $status > 299 || ($result['success'] ?? null) === false) {
                $failure = (string) (($result['error'] ?? null) ?: (($result['details'] ?? null) ?: "SMS failed ($status)"));
                $failures++;
            }
            self::finish($job->id, $job->lease_token, $failure);
        }
        self::reconcile();
        $this->line(json_encode(['success' => $failures === 0, 'processed' => count($jobs), 'failures' => $failures]));

        return self::SUCCESS;
    }

    /** claim_order_sms_jobs(): lease up to 20 due jobs (≤ 1 day old) for 2 minutes; parallel runs skip each other's rows. */
    public static function claim(): array
    {
        return DB::transaction(function () {
            $now = now('UTC');
            $ids = DB::table('order_sms_jobs')
                ->where('due_at', '<=', $now->format('Y-m-d H:i:s.u'))
                ->where('created_at', '>', $now->copy()->subDay()->format('Y-m-d H:i:s.u'))
                ->where(fn ($q) => $q->where('state', 'pending')
                    ->orWhere(fn ($q) => $q->where('state', 'processing')->where('lease_until', '<', $now->format('Y-m-d H:i:s.u'))))
                ->orderBy('due_at')->limit(20)->lock('FOR UPDATE SKIP LOCKED')->pluck('id')->all();
            $jobs = [];
            foreach ($ids as $id) {
                DB::table('order_sms_jobs')->where('id', $id)->update([
                    'state' => 'processing', 'attempts' => DB::raw('attempts + 1'), 'lease_token' => (string) Str::uuid(),
                    'lease_until' => $now->copy()->addMinutes(2)->format('Y-m-d H:i:s.u'), 'updated_at' => $now->format('Y-m-d H:i:s.u'),
                ]);
                $jobs[] = DB::table('order_sms_jobs')->where('id', $id)->first();
            }

            return $jobs;
        });
    }

    /** finish_order_sms_job(): done, or retry after 2 min × attempts, or failed after 5 attempts. */
    public static function finish(string $id, ?string $lease, ?string $error): void
    {
        $job = DB::table('order_sms_jobs')->where('id', $id)->where('lease_token', $lease)->first();
        if (! $job) {
            return;
        }
        $attempts = (int) $job->attempts;
        $now = now('UTC');
        DB::table('order_sms_jobs')->where('id', $id)->where('lease_token', $lease)->update([
            'state' => $error === null ? 'done' : ($attempts >= 5 ? 'failed' : 'pending'),
            'due_at' => $error === null || $attempts >= 5 ? $job->due_at : $now->copy()->addMinutes(2 * $attempts)->format('Y-m-d H:i:s.u'),
            'last_error' => $error, 'lease_token' => null, 'lease_until' => null, 'updated_at' => $now->format('Y-m-d H:i:s.u'),
        ]);
    }

    /** reconcile_order_sms_schedule() without the pg_cron part: expire jobs older than one day. */
    public static function reconcile(): void
    {
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        DB::table('order_sms_jobs')->whereIn('state', ['pending', 'processing'])
            ->where('created_at', '<=', now('UTC')->subDay()->format('Y-m-d H:i:s.u'))
            ->update(['state' => 'failed', 'last_error' => 'expired: older than 1 day', 'lease_token' => null, 'lease_until' => null, 'updated_at' => $now]);
    }
}
