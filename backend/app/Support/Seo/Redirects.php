<?php

namespace App\Support\Seo;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/** Old address → new address, for /lp/{slug}. One hop is enough: saving keeps chains collapsed. */
final class Redirects
{
    public const PREFIXES = ['/lp/'];

    /** "/product/My%20Stool/?x=1" → "/product/My Stool". Case is kept: slugs are case sensitive. */
    public static function normalize(string $path): string
    {
        $path = trim($path);
        $path = (string) preg_replace('~^https?://[^/]+~i', '', $path);
        $path = (string) preg_split('/[?#]/', $path, 2)[0];
        $path = rawurldecode($path);
        if ($path !== '' && $path[0] !== '/') {
            $path = '/'.$path;
        }

        return strlen($path) > 1 ? rtrim($path, '/') : $path;
    }

    public static function fromAllowed(string $from): bool
    {
        foreach (self::PREFIXES as $p) {
            if (str_starts_with($from, $p) && strlen($from) > strlen($p) && ! str_contains(substr($from, strlen($p)), '/')) {
                return true;
            }
        }

        return false;
    }

    /** Where the new address is: another page of this site ("/product/x") or a full http(s) address. */
    public static function normalizeTarget(string $to): string
    {
        $to = trim($to);
        if (preg_match('~^https?://~i', $to)) {
            if (! filter_var($to, FILTER_VALIDATE_URL)) {
                throw new InvalidArgumentException('The new address is not a valid link');
            }

            return $to;
        }
        if ($to === '' || $to[0] !== '/' || str_starts_with($to, '//')) {
            throw new InvalidArgumentException('The new address must start with / (a page of this site) or http(s)://');
        }

        return strlen($to) > 500 ? throw new InvalidArgumentException('The new address is too long') : $to;
    }

    public static function save(string $from, string $to, string $source = 'manual', ?string $userId = null): array
    {
        $from = self::normalize($from);
        if (! self::fromAllowed($from) || strlen($from) > 255) {
            throw new InvalidArgumentException('The old address must look like /lp/old-name');
        }
        $to = self::normalizeTarget($to);
        if (self::normalize($to) === $from) {
            throw new InvalidArgumentException('The old and new address are the same');
        }
        // Would the new address lead back here?
        $hop = self::normalize($to);
        for ($i = 0; $i < 5; $i++) {
            $next = DB::table('redirects')->where('from_path', $hop)->value('to_path');
            if ($next === null) {
                break;
            }
            $hop = self::normalize((string) $next);
            if ($hop === $from) {
                throw new InvalidArgumentException('That would send visitors round in a circle');
            }
        }
        $now = now('UTC')->format('Y-m-d H:i:s.u');
        $row = DB::table('redirects')->where('from_path', $from)->first();
        if ($row) {
            DB::table('redirects')->where('id', $row->id)->update(['to_path' => $to, 'source' => $source, 'updated_at' => $now]);
            $id = (string) $row->id;
        } else {
            $id = (string) Str::uuid();
            DB::table('redirects')->insert(['id' => $id, 'from_path' => $from, 'to_path' => $to, 'source' => $source, 'created_by' => $userId, 'created_at' => $now, 'updated_at' => $now]);
        }
        // Everything that pointed at the old address now points straight at the new one.
        DB::table('redirects')->where('to_path', $from)->where('id', '!=', $id)->update(['to_path' => $to, 'updated_at' => $now]);

        return ['id' => $id, 'from_path' => $from, 'to_path' => $to];
    }

    /** A product (or page) got a new slug: the old link goes to the new one, and a redirect away from the new slug is no longer needed. */
    public static function recordMove(string $prefix, string $oldSlug, string $newSlug): void
    {
        if ($oldSlug === '' || $newSlug === '' || $oldSlug === $newSlug) {
            return;
        }
        $old = $prefix.$oldSlug;
        $new = $prefix.$newSlug;
        DB::table('redirects')->where('from_path', $new)->delete();
        try {
            self::save($old, $new, 'auto');
        } catch (InvalidArgumentException) {
            // an address we cannot redirect (for example a slug with "/"): the product still saves
        }
    }

    public static function delete(string $id): void
    {
        DB::table('redirects')->where('id', $id)->delete();
    }

    /** The address to send this visitor to, or null. Counts the visit. */
    public static function resolve(string $path): ?string
    {
        $path = self::normalize($path);
        $row = DB::table('redirects')->where('from_path', $path)->first();
        if (! $row) {
            return null;
        }
        DB::table('redirects')->where('id', $row->id)->update(['hits' => DB::raw('hits + 1'), 'last_hit_at' => now('UTC')->format('Y-m-d H:i:s.u')]);

        return (string) $row->to_path;
    }

    public static function all(): array
    {
        return DB::table('redirects')->orderByDesc('created_at')->limit(1000)->get(['id', 'from_path', 'to_path', 'source', 'hits', 'last_hit_at', 'created_at'])
            ->map(fn ($r) => (array) $r)->all();
    }
}
