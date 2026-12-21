<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** tiktok-events: browser → our server → TikTok Events API, off unless fully set up. */
class TiktokEventsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function setting(string $key, array $value): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => $key, 'value' => json_encode($value)]], ['key'], ['value']);
    }

    private function on(): void
    {
        $this->setting('tracking_hub', ['tiktok' => ['enabled' => true, 'pixel_id' => 'CABC123XYZ99', 'events_api' => true]]);
        $this->setting('tracking_secrets', ['tiktok_access_token' => 'SECRET-TOKEN']);
    }

    private function send(array $body)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/tiktok-events', $body);
    }

    public function test_does_nothing_until_set_up(): void
    {
        Http::fake();
        $this->send(['event' => 'AddToCart', 'params' => []])->assertOk()->assertJson(['skipped' => 'off']);
        $this->setting('tracking_hub', ['tiktok' => ['enabled' => true, 'pixel_id' => 'CABC123XYZ99', 'events_api' => true]]);
        $this->send(['event' => 'AddToCart', 'params' => []])->assertOk()->assertJson(['skipped' => 'no_token']);
        Http::assertNothingSent();
    }

    public function test_unknown_event_is_refused(): void
    {
        $this->on();
        Http::fake();
        $this->send(['event' => 'Hack'])->assertStatus(400);
        Http::assertNothingSent();
    }

    public function test_purchase_is_sent_with_hashed_contact_and_event_id(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 0, 'message' => 'OK'], 200)]);
        $res = $this->send([
            'event' => 'CompletePayment', 'event_id' => 'purchase-123', 'url' => 'https://zabely.com/p/x', 'ttclid' => 'tt1',
            'params' => ['value' => 2999, 'contents' => [['content_id' => 'p1', 'quantity' => 2, 'price' => 1499.5]]],
            'customer' => ['phone' => '01712345678', 'email' => ' Rahim@Example.com '],
        ]);
        $res->assertOk()->assertJson(['ok' => true]);
        $this->assertStringNotContainsString('SECRET-TOKEN', $res->getContent());
        Http::assertSent(function ($r) {
            $d = $r['data'][0];

            return $r->hasHeader('Access-Token', 'SECRET-TOKEN')
                && $r['event_source_id'] === 'CABC123XYZ99'
                && $d['event'] === 'CompletePayment' && $d['event_id'] === 'purchase-123'
                && $d['user']['phone'] === hash('sha256', '+8801712345678')
                && $d['user']['email'] === hash('sha256', 'rahim@example.com')
                && $d['user']['ttclid'] === 'tt1'
                && $d['properties']['value'] == 2999 && $d['properties']['currency'] === 'BDT'
                && ! str_contains(json_encode($d), '01712345678');
        });
    }

    public function test_contact_is_never_sent_for_non_purchase_events(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 0], 200)]);
        $this->send(['event' => 'AddToCart', 'params' => ['value' => 10], 'customer' => ['phone' => '01712345678']])->assertOk();
        Http::assertSent(fn ($r) => ! isset($r['data'][0]['user']['phone']));
    }

    public function test_tiktok_rejection_is_reported(): void
    {
        $this->on();
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 40001, 'message' => 'bad token'], 200)]);
        $this->send(['event' => 'Search', 'params' => ['query' => 'stool']])->assertStatus(502)->assertJson(['ok' => false]);
    }

    public function test_phone_normalising(): void
    {
        $this->assertSame('+8801712345678', \App\Functions\TiktokEvents::phoneE164('+880 1712-345678'));
        $this->assertSame('+8801712345678', \App\Functions\TiktokEvents::phoneE164('01712345678'));
        $this->assertNull(\App\Functions\TiktokEvents::phoneE164('12345'));
    }
}
