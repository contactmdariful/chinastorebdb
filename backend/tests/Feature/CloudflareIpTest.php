<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class CloudflareIpTest extends TestCase
{
    public function test_visitor_ip_comes_from_cloudflare_only_when_trusted(): void
    {
        Route::get('/__ip', fn (\Illuminate\Http\Request $r) => $r->ip());
        $h = ['CF-Connecting-IP' => '103.10.20.30'];
        $viaCloudflare = fn () => $this->withServerVariables(['REMOTE_ADDR' => '172.70.1.2']);
        config(['services.trust_cloudflare' => false]);
        $viaCloudflare()->get('/__ip', $h)->assertSee('172.70.1.2');
        config(['services.trust_cloudflare' => true]);
        $viaCloudflare()->get('/__ip', $h)->assertSee('103.10.20.30');
        $viaCloudflare()->get('/__ip', ['CF-Connecting-IP' => 'not-an-ip'])->assertSee('172.70.1.2');
        $this->withServerVariables(['REMOTE_ADDR' => '2606:4700:10::1'])->get('/__ip', $h)->assertSee('103.10.20.30');
    }

    public function test_a_cloudflare_header_sent_straight_to_the_server_is_ignored(): void
    {
        Route::get('/__ip', fn (\Illuminate\Http\Request $r) => $r->ip());
        config(['services.trust_cloudflare' => true]);
        $this->withServerVariables(['REMOTE_ADDR' => '45.90.12.7'])
            ->get('/__ip', ['CF-Connecting-IP' => '103.10.20.30'])->assertSee('45.90.12.7');
        $this->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->get('/__ip', ['CF-Connecting-IP' => '103.10.20.30'])->assertSee('127.0.0.1');
    }
}
