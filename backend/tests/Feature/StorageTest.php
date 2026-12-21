<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class StorageTest extends TestCase
{
    use RefreshDatabase;

    private function staff(): array
    {
        $id = (string) Str::uuid();
        DB::table('users')->insert(['id' => $id, 'email' => 's@chinastorebdb.com', 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => 'staff']);
        $t = $this->postJson('/auth/v1/token?grant_type=password', ['email' => 's@chinastorebdb.com', 'password' => 'Secret123'])->json('access_token');
        $this->app['auth']->forgetGuards();

        return ['Authorization' => "Bearer $t"];
    }

    private function png(int $w, int $h): string
    {
        $im = imagecreatetruecolor($w, $h);
        ob_start();
        imagepng($im);

        return (string) ob_get_clean();
    }

    public function test_upload_rules_public_read_and_resize(): void
    {
        Storage::fake('public');
        $file = UploadedFile::fake()->createWithContent('rack.png', $this->png(800, 600));

        $this->post('/storage/v1/object/product-images/2026/rack.png', ['' => $file, 'cacheControl' => '3600'])->assertStatus(403);
        $h = $this->staff();
        $this->post('/storage/v1/object/product-images/2026/rack.png', ['' => $file, 'cacheControl' => '3600'], $h)
            ->assertOk()->assertJsonPath('Key', 'product-images/2026/rack.png');
        $this->post('/storage/v1/object/product-images/2026/rack.png', ['' => $file], $h)->assertStatus(409);
        $this->post('/storage/v1/object/product-images/2026/rack.png', ['' => $file], $h + ['x-upsert' => 'true'])->assertOk();
        $this->post('/storage/v1/object/product-images/../../.env', ['' => $file], $h)->assertStatus(400);

        // a multipart request whose file part PHP dropped must not create an empty object
        $this->post('/storage/v1/object/product-images/empty.png', ['cacheControl' => '3600'], $h + ['Content-Type' => 'multipart/form-data; boundary=x'])->assertStatus(400);
        $this->call('POST', '/storage/v1/object/product-images/raw.webp', [], [], [], $this->transformHeadersToServerVars($h + ['Content-Type' => 'image/webp']), 'RIFFxxxxWEBP')->assertOk();
        $this->assertSame('RIFFxxxxWEBP', Storage::disk('public')->get('product-images/raw.webp'));

        $bigText = UploadedFile::fake()->createWithContent('x.txt', 'hello');
        $this->post('/storage/v1/object/product-description-images/x.txt', ['' => $bigText], $h)->assertStatus(415);

        $this->get('/storage/v1/object/public/product-images/2026/rack.png')->assertOk();
        $thumb = $this->get('/storage/v1/render/image/public/product-images/2026/rack.png?width=200&height=200&resize=cover&quality=70');
        $thumb->assertOk()->assertHeader('Content-Type', 'image/webp');
        $size = getimagesize($thumb->baseResponse->getFile()->getPathname());
        $this->assertSame([200, 200], [$size[0], $size[1]]);

        $this->deleteJson('/storage/v1/object/product-images', ['prefixes' => ['2026/rack.png']], $h)->assertJsonPath('0.name', '2026/rack.png');
        $this->get('/storage/v1/object/public/product-images/2026/rack.png')->assertNotFound();
    }

    public function test_team_avatars_bucket_own_folder_for_non_admins(): void
    {
        Storage::fake('public');
        $h = $this->staff();
        $me = DB::table('users')->where('email', 's@chinastorebdb.com')->value('id');
        $img = fn () => UploadedFile::fake()->createWithContent('a.png', $this->png(40, 40));
        $this->post("/storage/v1/object/team-avatars/$me/avatar-1.webp", ['' => $img()], $h)->assertOk();
        $this->post('/storage/v1/object/team-avatars/someone-else/avatar-1.webp', ['' => $img()], $h)->assertStatus(403);
        $this->deleteJson('/storage/v1/object/team-avatars', ['prefixes' => ['someone-else/x.webp']], $h)->assertExactJson([]);
        $this->get("/storage/v1/object/public/team-avatars/$me/avatar-1.webp")->assertOk();
        $this->post("/storage/v1/object/team-avatars/$me/notes.txt", ['' => UploadedFile::fake()->createWithContent('n.txt', 'hi')], $h)->assertStatus(415);
    }

    public function test_list_bucket_for_media_library(): void
    {
        Storage::fake('public');
        $d = Storage::disk('public');
        $d->put('product-images/old.jpg', 'aaaa');
        touch($d->path('product-images/old.jpg'), time() - 3600);
        $d->put('product-images/new.png', 'bbbbbb');
        $d->put('product-images/.emptyFolderPlaceholder', '');
        $d->put('product-images/2026/inner.jpg', 'c');
        $body = ['prefix' => '', 'limit' => 200, 'offset' => 0, 'sortBy' => ['column' => 'created_at', 'order' => 'desc']];

        $this->postJson('/storage/v1/object/list/product-images', $body)->assertOk()->assertExactJson([]);
        $h = $this->staff();
        $r = $this->postJson('/storage/v1/object/list/product-images', $body, $h)->assertOk()->json();
        $this->assertSame(['new.png', 'old.jpg', '2026'], array_column($r, 'name'));
        $this->assertSame(6, $r[0]['metadata']['size']);
        $this->assertNull($r[2]['id']);
        $r = $this->postJson('/storage/v1/object/list/product-images', ['prefix' => '2026', 'search' => 'inn'], $h)->assertOk()->json();
        $this->assertSame(['inner.jpg'], array_column($r, 'name'));
        $this->postJson('/storage/v1/object/list/product-images', ['prefix' => '../..'], $h)->assertOk()->assertExactJson([]);
        $this->postJson('/storage/v1/object/list/nope', [], $h)->assertStatus(404);
    }
}
