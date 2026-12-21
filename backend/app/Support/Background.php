<?php

namespace App\Support;

use Illuminate\Support\Facades\Log;

/**
 * Work that runs after the response has been sent (EdgeRuntime.waitUntil on Supabase). PHP-FPM and
 * LiteSpeed close the connection first (Symfony calls fastcgi_finish_request / litespeed_finish_request),
 * so the customer never waits for it. Failures are logged, never shown.
 *
 * Tasks sit in our own queue that is emptied as it runs: Laravel never clears terminating() callbacks,
 * so registering each task there would repeat it after every later request in the same process.
 */
final class Background
{
    /** @var list<array{string, callable}> */
    private static array $tasks = [];

    private static ?object $hookedApp = null;

    public static function run(string $label, callable $task): void
    {
        self::$tasks[] = [$label, $task];
        $app = app();
        if (self::$hookedApp !== $app) {
            self::$hookedApp = $app;
            $app->terminating(fn () => self::drain());
        }
    }

    public static function drain(): void
    {
        while (self::$tasks !== []) {
            [$label, $task] = array_shift(self::$tasks);
            try {
                $task();
            } catch (\Throwable $e) {
                Log::error($label, ['error' => $e->getMessage()]);
            }
        }
    }
}
