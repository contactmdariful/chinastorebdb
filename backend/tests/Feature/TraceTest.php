<?php

namespace Tests\Feature;

use Tests\TestCase;

class TraceTest extends TestCase
{
    public function test_trace_answers_like_cloudflare_with_the_visitor_country(): void
    {
        $dir = sys_get_temp_dir().'/geo-'.uniqid();
        mkdir($dir);
        file_put_contents("$dir/v4.bin", pack('NN', ip2long('1.6.0.0'), ip2long('1.6.1.255')).'IN'.pack('NN', ip2long('103.72.64.0'), ip2long('103.72.67.255')).'BD');
        $end = inet_pton('2401:1900:ffff:ffff:ffff:ffff:ffff:ffff');
        file_put_contents("$dir/v6.bin", inet_pton('2401:1900::').$end.'BD');
        config(['services.geo_dir' => $dir]);

        $r = $this->call('GET', '/cdn-cgi/trace', [], [], [], ['REMOTE_ADDR' => '103.72.64.97'])->assertOk();
        $this->assertStringContainsString('no-store', (string) $r->headers->get('Cache-Control'));
        $this->assertStringContainsString("\nloc=BD\n", $r->getContent());
        $this->assertMatchesRegularExpression('/^h=[a-z0-9.-]+$/m', $r->getContent());
        $this->assertStringContainsString("\nloc=BD\n", $this->call('GET', '/cdn-cgi/trace', [], [], [], ['REMOTE_ADDR' => '2401:1900::5'])->getContent());
        $this->assertStringContainsString("\nloc=XX\n", $this->call('GET', '/cdn-cgi/trace', [], [], [], ['REMOTE_ADDR' => '8.8.8.8'])->getContent());
        $this->assertStringContainsString("\nloc=IN\n", $this->call('GET', '/cdn-cgi/trace', [], [], [], ['REMOTE_ADDR' => '1.6.1.7'])->getContent());
    }
}
