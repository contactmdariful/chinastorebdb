<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// cPanel cron (installed by deploy/remote-deploy.sh): `* * * * * cd ~/zabely-app/current && php artisan schedule:run`
Schedule::command('zabely:process-order-sms')->everyMinute()->withoutOverlapping(5);
Schedule::command('zabely:sync-courier-status')->everyThirtyMinutes()->withoutOverlapping(10);
Schedule::command('zabely:sync-courier-payments')->hourlyAt(17)->withoutOverlapping(15);
Schedule::command('zabely:low-stock-alert')->everyMinute()->withoutOverlapping(5);
Schedule::command('zabely:send-meta-events')->everyMinute()->withoutOverlapping(3);
Schedule::command('zabely:send-purchases')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('zabely:sync-ad-spend')->hourlyAt(41)->withoutOverlapping(20);
Schedule::command('zabely:send-ad-purchases')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::call(fn () => \App\Support\Meta\MetaEventLog::prune(30))->dailyAt('03:17')->name('prune-meta-event-log')->withoutOverlapping(10);
Schedule::command('zabely:catch-up-orders')->everyFiveMinutes()->withoutOverlapping(10)
    ->when(fn () => ($s = config('services.catchup_since')) && now()->lt(\Illuminate\Support\Carbon::parse($s)->addDays(3)));
// Courier ratings for recent orders that never got one (incomplete orders, provider was down): a few phones per run.
Schedule::call(fn () => \App\Support\Courier\RatingWarmup::sweep(10))->everyFiveMinutes()->name('courier-rating-sweep')->withoutOverlapping(10);
// WhatsApp: keep the connector process alive (start / restart after a deploy / stop when off), then send a few queued messages.
Schedule::call(fn () => \App\Support\WhatsApp\WhatsApp::watch())->everyMinute()->name('whatsapp-watch')->withoutOverlapping(10);
Schedule::call(fn () => \App\Support\WhatsApp\WhatsApp::dispatchDue())->everyMinute()->name('whatsapp-dispatch')->withoutOverlapping(10);
// Incomplete-order recovery messages (WhatsApp / SMS), only when switched on in Settings.
Schedule::call(fn () => \App\Support\Recovery\Recovery::sweep())->everyMinute()->name('recovery-sweep')->withoutOverlapping(10);
// E-mail: send a few queued mails (only when switched on in Settings → E-mail).
Schedule::call(fn () => \App\Support\Mail\SiteMail::dispatchDue())->everyMinute()->name('mail-dispatch')->withoutOverlapping(10);

// Sign-in attempt log: keep 90 days.
Schedule::call(fn () => \App\Support\Auth\LoginLog::prune(90))->dailyAt('03:41')->name('prune-login-events')->withoutOverlapping(10);

// Backups: the nightly database backup (Sundays also the uploads), a requested "Back up now", and a morning check that a good one exists.
Schedule::call(fn () => \App\Support\Backup\Backup::nightly())->timezone('Asia/Dhaka')->dailyAt('03:10')->name('backup-nightly')->withoutOverlapping(120);
Schedule::call(fn () => \App\Support\Backup\Backup::runIfRequested())->everyMinute()->name('backup-requested')->withoutOverlapping(60);
