<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** In production the schema answers are kept in bootstrap/cache/table-meta.php, so a REST read no longer asks the database for them. */
class TableMetaCacheTest extends TestCase
{
    use RefreshDatabase;

    private string $file;

    protected function setUp(): void
    {
        parent::setUp();
        $this->file = $this->app->bootstrapPath('cache/table-meta.php');
        @unlink($this->file);
    }

    protected function tearDown(): void
    {
        @unlink($this->file);
        TableMeta::flush();
        parent::tearDown();
    }

    public function test_schema_answers_are_saved_once_and_reused(): void
    {
        $this->app['env'] = 'production';
        TableMeta::flush();
        $cols = TableMeta::columns('products');
        $pk = TableMeta::primaryKey('products');
        $fks = TableMeta::foreignKeys('order_items');
        TableMeta::columns('no_such_table');
        $this->app->terminate();
        $this->assertFileExists($this->file);
        $saved = include $this->file;
        $this->assertSame($cols, $saved['columns']['products']);
        $this->assertArrayNotHasKey('no_such_table', $saved['columns']);

        // next request: nothing asked from information_schema
        TableMeta::flush();
        DB::enableQueryLog();
        $this->assertSame([$cols, $pk, $fks], [TableMeta::columns('products'), TableMeta::primaryKey('products'), TableMeta::foreignKeys('order_items')]);
        $this->assertSame([], DB::getQueryLog());
    }

    public function test_not_kept_outside_production(): void
    {
        TableMeta::flush();
        TableMeta::columns('products');
        $this->app->terminate();
        $this->assertFileDoesNotExist($this->file);
    }
}
