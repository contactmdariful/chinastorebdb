<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** The admin "Send test" buttons: one test event (with a Test Event Code) to the chosen Pixel with its own token. */
class MetaPixelTestTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): array
    {
        $id = (string) Str::uuid();
        $email = 'pt-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'super_admin']);
        $this->flushHeaders();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $token"];
    }

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config', 'value' => json_encode([
            'pixel_id' => '1111111', 'server_capi_enabled' => true, 'extra_pixels' => [['id' => '2222222', 'browser' => true, 'server' => true]]])]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_secrets', 'value' => json_encode(['capi_access_token' => 'EAAG-MAIN'])]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_extra_capi_2222222', 'value' => json_encode(['token' => 'EAAG-EXTRA'])]);
        Http::fake(['graph.facebook.com/*' => Http::response(['events_received' => 1], 200)]);
    }

    public function test_sends_one_test_event_to_the_chosen_pixel_with_its_token(): void
    {
        $h = $this->admin();
        $this->withHeaders($h)->postJson('/functions/v1/meta-pixel-test', ['pixel' => '2222222', 'test_event_code' => 'TEST777'])
            ->assertOk()->assertJson(['ok' => true, 'events_received' => 1]);
        $this->withHeaders($h)->postJson('/functions/v1/meta-pixel-test', ['pixel' => 'main', 'test_event_code' => 'TEST888'])->assertJson(['ok' => true]);
        $sent = Http::recorded()->map(fn ($p) => [$p[0]->url(), json_decode($p[0]->body(), true)['test_event_code']])->values()->all();
        $this->assertStringStartsWith('https://graph.facebook.com/v26.0/2222222/events?access_token=EAAG-EXTRA', $sent[0][0]);
        $this->assertSame('TEST777', $sent[0][1]);
        $this->assertStringStartsWith('https://graph.facebook.com/v26.0/1111111/events?access_token=EAAG-MAIN', $sent[1][0]);
        $this->assertSame(0, DB::table('meta_event_log')->count()); // never logged as a live event
    }

    public function test_needs_an_admin_a_code_and_a_listed_pixel(): void
    {
        $this->postJson('/functions/v1/meta-pixel-test', ['pixel' => 'main', 'test_event_code' => 'T1'])->assertStatus(401);
        $h = $this->admin();
        $this->withHeaders($h)->postJson('/functions/v1/meta-pixel-test', ['pixel' => 'main', 'test_event_code' => ''])->assertStatus(422);
        $this->withHeaders($h)->postJson('/functions/v1/meta-pixel-test', ['pixel' => '9999999', 'test_event_code' => 'T1'])->assertJson(['ok' => false]);
        Http::assertNothingSent();
    }
}
