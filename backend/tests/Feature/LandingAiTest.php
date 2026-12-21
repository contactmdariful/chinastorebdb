<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class LandingAiTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'sk-ant-api03-TESTKEYTESTKEYTESTKEY1234';

    private function as(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@chinastorebdb.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $t = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$t];
    }

    private function ai(array $b, array $h = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/landing-ai', $b, $h);
    }

    private function enable(array $h, array $extra = []): void
    {
        $this->ai(['action' => 'settings_save', 'settings' => ['api_key' => self::KEY, 'enabled' => true] + $extra], $h)->assertOk();
    }

    private function fakeAnswer(array $json, int $in = 1000, int $out = 500): void
    {
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => "Here you go:\n".json_encode($json, JSON_UNESCAPED_UNICODE)]], 'usage' => ['input_tokens' => $in, 'output_tokens' => $out]])]);
    }

    public function test_key_is_stored_encrypted_and_never_returned(): void
    {
        $h = $this->as('admin');
        $this->ai(['action' => 'settings_save', 'settings' => ['api_key' => 'not-a-key']], $h)->assertStatus(422);
        $this->enable($h);
        $r = $this->ai(['action' => 'settings_get'], $h)->assertOk();
        $this->assertTrue($r->json('settings.has_key'));
        $this->assertStringNotContainsString(self::KEY, $r->getContent());
        $this->assertStringNotContainsString(self::KEY, (string) DB::table('landing_settings')->where('key', 'ai')->value('value'));
        $this->assertStringNotContainsString(self::KEY, $this->ai(['action' => 'status'], $h)->getContent());
        $this->assertTrue($this->ai(['action' => 'status'], $h)->json('status.enabled'));

        // saving again without a key keeps the old one
        $this->ai(['action' => 'settings_save', 'settings' => ['enabled' => true, 'daily_limit' => 5]], $h)->assertOk()->assertJson(['settings' => ['has_key' => true, 'daily_limit' => 5]]);
        $this->ai(['action' => 'settings_save', 'settings' => ['clear_key' => true]], $h);
        $this->assertFalse($this->ai(['action' => 'status'], $h)->json('status.enabled'));
    }

    public function test_only_admins_change_settings_and_the_ai_is_off_until_enabled(): void
    {
        $manager = $this->as('manager');
        $this->ai(['action' => 'settings_save', 'settings' => ['api_key' => self::KEY]], $manager)->assertStatus(403);
        $this->ai(['action' => 'status'])->assertStatus(401);

        $this->ai(['action' => 'copy', 'part' => 'a'], $manager)->assertStatus(429)->assertJsonPath('error', fn ($e) => str_contains($e, 'switched off'));
        Http::assertNothingSent();
    }

    public function test_copy_is_cleaned_and_usage_is_logged(): void
    {
        $h = $this->as('admin');
        $this->enable($h);
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Honey', 'slug' => 'honey', 'price' => 900, 'cost_price' => 123456, 'is_active' => 1]);
        $this->fakeAnswer(['headline' => '<b>খাঁটি মধু</b>', 'benefits' => [['icon' => 'Evil', 'title' => 'ভালো', 'text' => 't'], ['icon' => 'Leaf', 'title' => 'x', 'text' => 'y']], 'cta' => 'অর্ডার', 'trust' => ['ক্যাশ অন ডেলিভারি']]);

        $r = $this->ai(['action' => 'copy', 'part' => 'a', 'product_id' => $p, 'brief' => 'গ্রামের মধু'], $h)->assertOk();
        $this->assertSame('খাঁটি মধু', $r->json('copy.headline'));
        $this->assertSame('Sparkles', $r->json('copy.benefits.0.icon'));
        $this->assertSame('Leaf', $r->json('copy.benefits.1.icon'));
        $this->assertSame(['ক্যাশ অন ডেলিভারি'], $r->json('copy.trust'));
        Http::assertSent(fn ($req) => $req->hasHeader('x-api-key', self::KEY) && ! str_contains($req->body(), '123456') && str_contains($req->body(), 'Honey'));

        $run = DB::table('landing_ai_runs')->first();
        $this->assertSame('copy', $run->kind);
        $this->assertSame(1000 * 3 + 500 * 15, (int) $run->cost_micro);
        $this->assertSame(1, $this->ai(['action' => 'status'], $h)->json('status.runs_today'));
    }

    public function test_daily_limit_and_budget_stop_further_calls(): void
    {
        $h = $this->as('admin');
        $this->enable($h, ['daily_limit' => 1]);
        $this->fakeAnswer(['text' => 'নতুন']);
        $this->ai(['action' => 'rewrite', 'text' => 'পুরনো', 'instruction' => 'ছোট করো'], $h)->assertOk()->assertJson(['text' => 'নতুন']);
        $this->ai(['action' => 'rewrite', 'text' => 'পুরনো', 'instruction' => 'ছোট করো'], $h)->assertStatus(429);

        $this->ai(['action' => 'settings_save', 'settings' => ['daily_limit' => 100, 'monthly_budget_usd' => 0.0001, 'enabled' => true]], $h);
        $this->ai(['action' => 'rewrite', 'text' => 'পুরনো', 'instruction' => 'ছোট করো'], $h)->assertStatus(429)->assertJsonPath('error', fn ($e) => str_contains($e, 'budget'));
    }

    public function test_assistant_steps_are_filtered_to_safe_edits(): void
    {
        $h = $this->as('admin');
        $this->enable($h);
        $this->fakeAnswer(['summary' => 'ঠিক আছে', 'ops' => [
            ['op' => 'style', 'id' => 'w1', 'device' => 'mobile', 'patch' => ['size' => 28, 'color' => '#ff0000', 'evil' => 'x', 'bg' => '<script>']],
            ['op' => 'props', 'id' => 'w1', 'patch' => ['text' => 'নতুন লেখা', 'html' => '<img onerror=x>']],
            ['op' => 'move_section', 'id' => 's2', 'to' => 0],
            ['op' => 'delete_everything', 'id' => 'x'],
            ['op' => 'remove', 'id' => 'w9'],
        ]]);
        $r = $this->ai(['action' => 'assist', 'instruction' => 'মোবাইলে হেডিং ছোট করো', 'outline' => [['id' => 's1']]], $h)->assertOk();
        $ops = $r->json('ops');
        $this->assertCount(4, $ops);
        $this->assertSame(['size' => 28, 'color' => '#ff0000'], $ops[0]['patch']);
        $this->assertSame(['text' => 'নতুন লেখা'], $ops[1]['patch']);
        $this->assertSame('move_section', $ops[2]['op']);
    }

    public function test_api_errors_are_friendly_and_never_show_the_key(): void
    {
        $h = $this->as('admin');
        $this->enable($h);
        Http::fake(['api.anthropic.com/*' => Http::response(['error' => ['message' => 'invalid x-api-key '.self::KEY]], 401)]);
        $r = $this->ai(['action' => 'test'], $h)->assertStatus(502);
        $this->assertStringContainsString('rejected', $r->json('error'));
        $this->assertStringNotContainsString(self::KEY, $r->getContent());
        $this->assertSame(0, (int) DB::table('landing_ai_runs')->where('ok', 1)->count());
    }
}
