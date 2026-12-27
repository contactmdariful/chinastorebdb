<?php

namespace App\Functions;

use App\Support\Db\Rows;
use App\Support\Finance\SheetRows;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Product import (Products → Import): a CSV or .xlsx with one product per row.
 *  - "preview" reads the file and says, per row, whether it would create a product, update one or is wrong. Nothing is saved.
 *  - "apply" does the same checks again and saves the rows that are fine (rows with errors are skipped, never half-saved).
 * A row is matched to an existing product by SKU, else by slug; otherwise it is new. Empty cells leave existing values alone.
 * Stock is taken only for NEW products: stock of an existing product is changed in Inventory (stock count), so it stays logged.
 * Categories and brands must already exist (matched by name); nothing is created on the side.
 *
 * Body: { action: "preview"|"apply", file_name, file_base64 }. Super Admin, Admin or Manager only.
 */
final class ProductImport extends EdgeFunction
{
    private const MAX_BYTES = 5 * 1024 * 1024;

    private const MAX_ROWS = 500;

    /** Header (lower-case) → field. */
    private const HEADERS = [
        'name' => 'name', 'product name' => 'name', 'title' => 'name',
        'sku' => 'sku', 'slug' => 'slug',
        'price' => 'price', 'regular price' => 'price', 'selling price' => 'price',
        'compare price' => 'compare_price', 'compare at price' => 'compare_price', 'mrp' => 'compare_price',
        'cost price' => 'cost_price', 'cost' => 'cost_price', 'buying price' => 'cost_price',
        'stock' => 'stock', 'quantity' => 'stock', 'stock quantity' => 'stock', 'qty' => 'stock',
        'status' => 'status', 'featured' => 'featured', 'categories' => 'categories', 'category' => 'categories', 'brand' => 'brand',
        'short description' => 'short_description', 'description' => 'description', 'image' => 'image', 'image url' => 'image', 'images' => 'image',
    ];

    public function handle(Request $request, string $subpath): Response
    {
        $user = $request->user();
        $acc = $user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin', 'manager')) {
            return $this->json(['error' => 'Not allowed'], $user ? 403 : 401);
        }
        $b = json_decode($request->getContent() ?: '{}', true);
        $b = is_array($b) ? $b : [];
        $action = (string) ($b['action'] ?? 'preview');
        if (! in_array($action, ['preview', 'apply'], true)) {
            return $this->json(['error' => 'Invalid action'], 400);
        }
        $bytes = base64_decode((string) ($b['file_base64'] ?? ''), true);
        if ($bytes === false || $bytes === '') {
            return $this->json(['error' => 'Choose a product file'], 400);
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            return $this->json(['error' => 'File too large (max 5 MB)'], 400);
        }
        try {
            $sheet = SheetRows::read($bytes, mb_substr((string) ($b['file_name'] ?? 'products'), 0, 120));
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage()], 400);
        }
        $parsed = $this->parse($sheet);
        if (isset($parsed['error'])) {
            return $this->json(['error' => $parsed['error']], 400);
        }

        return $this->json($action === 'apply' ? DB::transaction(fn () => $this->run($parsed['rows'], true)) : $this->run($parsed['rows'], false));
    }

    /** @return array{rows: list<array>}|array{error: string} */
    private function parse(array $sheet): array
    {
        $sheet = array_values(array_filter($sheet, fn ($r) => count(array_filter($r, fn ($c) => trim((string) $c) !== '')) > 0));
        if ($sheet === []) {
            return ['error' => 'The file is empty'];
        }
        $map = [];
        foreach ($sheet[0] as $i => $h) {
            $key = self::HEADERS[mb_strtolower(trim((string) $h))] ?? null;
            if ($key !== null && ! in_array($key, $map, true)) {
                $map[$i] = $key;
            }
        }
        if (! in_array('name', $map, true)) {
            return ['error' => 'The first row must have a "Name" column'];
        }
        if (count($sheet) - 1 > self::MAX_ROWS) {
            return ['error' => 'Up to '.self::MAX_ROWS.' products per file: split the file'];
        }
        $rows = [];
        foreach (array_slice($sheet, 1, null, true) as $n => $cells) {
            $row = ['line' => $n + 1];
            foreach ($map as $i => $field) {
                $row[$field] = trim((string) ($cells[$i] ?? ''));
            }
            $rows[] = $row;
        }

        return ['rows' => $rows];
    }

    private function number(string $v, string $label, array &$errors, float $max = 10_000_000): ?float
    {
        if ($v === '') {
            return null;
        }
        $clean = str_replace([',', '৳', ' '], '', $v);
        if (! is_numeric($clean) || (float) $clean < 0 || (float) $clean > $max) {
            $errors[] = "$label \"$v\" is not a valid amount";

            return null;
        }

        return round((float) $clean, 2);
    }

    /** One pass over the rows: decides every row, and (when $save) writes the good ones. */
    private function run(array $rows, bool $save): array
    {
        $cats = DB::table('categories')->get(['id', 'name_en'])->mapWithKeys(fn ($c) => [mb_strtolower(trim((string) $c->name_en)) => $c->id])->all();
        $brands = DB::table('brands')->get(['id', 'name'])->mapWithKeys(fn ($b) => [mb_strtolower(trim((string) $b->name)) => $b->id])->all();
        $taken = DB::table('products')->pluck('slug')->map(fn ($s) => mb_strtolower((string) $s))->flip()->all();
        $seenSku = [];
        $seenSlug = [];
        $out = [];
        $count = ['create' => 0, 'update' => 0, 'error' => 0];

        foreach ($rows as $r) {
            $errors = [];
            $notes = [];
            $name = $r['name'] ?? '';
            if ($name === '' || mb_strlen($name) > 255) {
                $errors[] = 'Name is required (up to 255 characters)';
            }
            $sku = $r['sku'] ?? '';
            $slugIn = $r['slug'] ?? '';
            if ($sku !== '' && isset($seenSku[mb_strtolower($sku)])) {
                $errors[] = "SKU \"$sku\" appears twice in this file (line {$seenSku[mb_strtolower($sku)]})";
            }
            if ($slugIn !== '' && isset($seenSlug[mb_strtolower($slugIn)])) {
                $errors[] = "Slug \"$slugIn\" appears twice in this file";
            }
            $existing = null;
            if ($sku !== '') {
                $existing = DB::table('products')->whereRaw('lower(sku) = ?', [mb_strtolower($sku)])->first(['id', 'slug', 'name_en']);
            }
            if (! $existing && $slugIn !== '') {
                $existing = DB::table('products')->where('slug', Str::slug($slugIn, '-') ?: $slugIn)->first(['id', 'slug', 'name_en']);
            }
            $price = $this->number($r['price'] ?? '', 'Price', $errors);
            $compare = $this->number($r['compare_price'] ?? '', 'Compare price', $errors);
            $cost = $this->number($r['cost_price'] ?? '', 'Cost price', $errors);
            if (! $existing && $price === null) {
                $errors[] = 'Price is required for a new product';
            }
            $stock = null;
            if (($r['stock'] ?? '') !== '') {
                $s = str_replace(',', '', $r['stock']);
                if (! is_numeric($s) || (int) $s != $s || (int) $s < 0 || (int) $s > 1_000_000) {
                    $errors[] = "Stock \"{$r['stock']}\" must be a whole number";
                } else {
                    $stock = (int) $s;
                }
            }
            $active = null;
            if (($r['status'] ?? '') !== '') {
                $st = mb_strtolower($r['status']);
                if (in_array($st, ['active', 'publish', 'published', 'yes', '1', 'visible'], true)) {
                    $active = true;
                } elseif (in_array($st, ['inactive', 'draft', 'hidden', 'no', '0'], true)) {
                    $active = false;
                } else {
                    $errors[] = "Status \"{$r['status']}\" must be Active or Inactive";
                }
            }
            $featured = null;
            if (($r['featured'] ?? '') !== '') {
                $featured = in_array(mb_strtolower($r['featured']), ['yes', 'true', '1', 'featured'], true);
            }
            $catIds = [];
            foreach (array_filter(array_map('trim', preg_split('/[;|]/', $r['categories'] ?? '') ?: [])) as $cn) {
                if (isset($cats[mb_strtolower($cn)])) {
                    $catIds[] = $cats[mb_strtolower($cn)];
                } else {
                    $notes[] = "Category \"$cn\" does not exist: skipped";
                }
            }
            $brandId = null;
            if (($r['brand'] ?? '') !== '') {
                $brandId = $brands[mb_strtolower($r['brand'])] ?? null;
                $brandId === null && ($notes[] = "Brand \"{$r['brand']}\" does not exist: skipped");
            }
            $image = $r['image'] ?? '';
            if ($image !== '') {
                $image = trim(preg_split('/[\s,|]+/', $image)[0] ?? '');
                if (! preg_match('#^https?://\S{4,990}$#i', $image)) {
                    $notes[] = 'Image link is not a web address: skipped';
                    $image = '';
                }
            }
            if ($existing && $stock !== null) {
                $notes[] = 'Stock is not changed for an existing product: use Inventory → Stock count';
            }

            if ($errors) {
                $count['error']++;
                $out[] = ['line' => $r['line'], 'name' => $name, 'action' => 'error', 'messages' => $errors];

                continue;
            }
            $sku !== '' && ($seenSku[mb_strtolower($sku)] = $r['line']);
            $slugIn !== '' && ($seenSlug[mb_strtolower($slugIn)] = true);

            if ($existing) {
                $count['update']++;
                if ($save) {
                    $set = array_filter(['name_en' => $name, 'price' => $price, 'compare_price' => $compare, 'cost_price' => $cost, 'is_active' => $active, 'is_featured' => $featured,
                        'brand_id' => $brandId, 'sku' => $sku !== '' ? $sku : null, 'short_description' => ($r['short_description'] ?? '') !== '' ? $r['short_description'] : null,
                        'description_html' => ($r['description'] ?? '') !== '' ? $r['description'] : null], fn ($v) => $v !== null);
                    $set === [] || Rows::update('products', ['id' => $existing->id], $set);
                    foreach ($catIds as $cid) {
                        DB::table('product_categories')->where('product_id', $existing->id)->where('category_id', $cid)->exists()
                            || DB::table('product_categories')->insert(['id' => (string) Str::uuid(), 'product_id' => $existing->id, 'category_id' => $cid]);
                    }
                    if ($image !== '' && ! DB::table('product_images')->where('product_id', $existing->id)->exists()) {
                        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $existing->id, 'image_url' => $image, 'alt_text' => mb_substr($name, 0, 200), 'sort_order' => 0]);
                    }
                }
                $out[] = ['line' => $r['line'], 'name' => $name, 'action' => 'update', 'messages' => $notes];

                continue;
            }

            $count['create']++;
            $base = Str::slug($slugIn !== '' ? $slugIn : $name, '-') ?: 'product-'.Str::lower(Str::random(5));
            $slug = $base;
            for ($i = 2; isset($taken[mb_strtolower($slug)]); $i++) {
                $slug = $base.'-'.$i;
            }
            $taken[mb_strtolower($slug)] = true;
            if ($save) {
                $id = (string) Str::uuid();
                Rows::insert('products', ['id' => $id, 'name_en' => $name, 'slug' => $slug, 'sku' => $sku !== '' ? $sku : null, 'price' => $price, 'compare_price' => $compare,
                    'cost_price' => $cost, 'is_active' => $active ?? true, 'is_featured' => $featured ?? false, 'brand_id' => $brandId,
                    'short_description' => ($r['short_description'] ?? '') !== '' ? $r['short_description'] : null, 'description_html' => ($r['description'] ?? '') !== '' ? $r['description'] : null]);
                Rows::insert('product_variants', ['id' => (string) Str::uuid(), 'product_id' => $id, 'stock' => $stock ?? 0]);
                foreach (array_unique($catIds) as $cid) {
                    DB::table('product_categories')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'category_id' => $cid]);
                }
                if ($image !== '') {
                    DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'image_url' => $image, 'alt_text' => mb_substr($name, 0, 200), 'sort_order' => 0]);
                }
            }
            $out[] = ['line' => $r['line'], 'name' => $name, 'action' => 'create', 'slug' => $slug, 'messages' => $notes];
        }

        return ['saved' => $save, 'rows' => count($rows), 'create' => $count['create'], 'update' => $count['update'], 'error' => $count['error'], 'items' => $out];
    }
}
