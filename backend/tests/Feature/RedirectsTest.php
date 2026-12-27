<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use App\Support\Seo\Redirects;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Redirect manager: old /lp addresses lead to the new ones. */
class RedirectsTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        Cache::flush();
        $this->dir = sys_get_temp_dir().'/zb-redir-'.Str::random(6);
        mkdir($this->dir, 0777, true);
        file_put_contents($this->dir.'/index.html', '<!doctype html><html><head><meta charset="UTF-8" /><title>Zabely</title></head><body><div id="root"></div></body></html>');
        $this->app->usePublicPath($this->dir);
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function login(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => 'Bearer '.$token];
    }

    private function api(array $body, array $headers = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/redirects', $body, $headers);
    }

    public function test_a_second_change_points_old_links_straight_at_the_newest_and_going_back_removes_the_redirect(): void
    {
        Redirects::recordMove('/lp/', 'a', 'b');
        Redirects::recordMove('/lp/', 'b', 'c');
        $this->assertSame('/lp/c', DB::table('redirects')->where('from_path', '/lp/a')->value('to_path'));
        $this->assertSame('/lp/c', DB::table('redirects')->where('from_path', '/lp/b')->value('to_path'));
        Redirects::recordMove('/lp/', 'c', 'a');
        $this->assertSame(0, DB::table('redirects')->where('from_path', '/lp/a')->count());
        $this->assertSame('/lp/a', DB::table('redirects')->where('from_path', '/lp/c')->value('to_path'));
        $this->assertSame('/lp/a', DB::table('redirects')->where('from_path', '/lp/b')->value('to_path'));
    }

    public function test_manual_redirects_work_for_landing_pages_and_reject_bad_input(): void
    {
        $h = $this->login('manager');
        $this->api(['action' => 'save', 'from' => '/lp/old-offer', 'to' => '/lp/new-offer'], $h)->assertOk();
        $this->get('/lp/old-offer?x=1')->assertStatus(301)->assertRedirect('/lp/new-offer?x=1');
        $this->api(['action' => 'save', 'from' => '/about', 'to' => '/lp/stool'], $h)->assertStatus(422);
        $this->api(['action' => 'save', 'from' => '/lp/x', 'to' => '/lp/x'], $h)->assertStatus(422);
        $this->api(['action' => 'save', 'from' => '/lp/x', 'to' => 'javascript:alert(1)'], $h)->assertStatus(422);
        $this->api(['action' => 'save', 'from' => '/lp/x', 'to' => '//evil.example'], $h)->assertStatus(422);
        $this->api(['action' => 'save', 'from' => '/lp/x', 'to' => 'https://example.com/shop'], $h)->assertOk();
        // x → y, then y → x would be a circle
        $this->api(['action' => 'save', 'from' => '/lp/y', 'to' => '/lp/x'], $h)->assertOk();
        $this->api(['action' => 'save', 'from' => '/lp/x', 'to' => '/lp/y'], $h)->assertStatus(422);
    }

    public function test_list_and_delete_need_admin_roles(): void
    {
        $this->api(['action' => 'list'])->assertStatus(401);
        $this->api(['action' => 'list'], $this->login('staff'))->assertStatus(403);
        $h = $this->login('admin');
        $id = $this->api(['action' => 'save', 'from' => '/lp/old', 'to' => '/lp/stool'], $h)->json('id');
        $rows = $this->api(['action' => 'list'], $h)->assertOk()->json('redirects');
        $this->assertSame('/lp/old', $rows[0]['from_path']);
        $this->api(['action' => 'delete', 'id' => $id], $h)->assertOk();
        $this->assertSame(0, DB::table('redirects')->count());
        $this->api(['action' => 'nope'], $h)->assertStatus(400);
    }

    public function test_normalize_handles_encoded_slugs_and_trailing_slashes(): void
    {
        $this->assertSame('/lp/শু র্যাক', Redirects::normalize('https://chinastorebdb.com/lp/'.rawurlencode('শু র্যাক').'/?a=1'));
        $this->assertSame('/lp/x', Redirects::normalize('lp/x/'));
    }
}
