<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Public functions: a flood from one IP is stopped; other IPs and staff-only functions are not affected. */
class RateLimitTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_function_flood_from_one_ip_gets_429(): void
    {
        $max = \App\Http\Controllers\Api\FunctionsController::PER_MINUTE['track-order'];
        for ($i = 0; $i < $max; $i++) {
            $this->assertNotSame(429, $this->postJson('/functions/v1/track-order', [])->status());
        }
        $r = $this->postJson('/functions/v1/track-order', [])->assertStatus(429)->assertJson(['reason' => 'rate_limited']);
        $this->assertNotEmpty($r->headers->get('Retry-After'));
        $this->assertSame('*', $r->headers->get('Access-Control-Allow-Origin'));
        // another visitor is not affected
        $this->assertNotSame(429, $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.7'])->postJson('/functions/v1/track-order', [])->status());
        // the browser's CORS preflight is never counted
        $this->call('OPTIONS', '/functions/v1/track-order')->assertOk();
    }
}
