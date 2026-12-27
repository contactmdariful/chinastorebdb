<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Offer popups. The server hands out the active ones and counts views, clicks and closes per day;
 * the browser applies the rules (pages, audience, trigger, frequency) because they depend on the visitor.
 */
final class Popups
{
    public const EVENTS = ['view', 'click', 'close'];

    /** Pages a popup never shows on, whatever its settings: checkout, orders, the account and the admin. */
    public const BLOCKED_PREFIXES = ['/admin', '/cart', '/checkout', '/order-success', '/payment-', '/account', '/my-orders', '/track-order', '/invoice', '/customer'];

    /**
     * Checks and cleans the rules from the admin form. Throws InvalidArgumentException with a plain message.
     *
     * @return array the rules to store
     */
    public static function normalize(array $in): array
    {
        $mode = in_array($in['pages_mode'] ?? 'all', ['all', 'home', 'specific'], true) ? ($in['pages_mode'] ?? 'all') : 'all';
        $paths = [];
        foreach (is_array($in['paths'] ?? null) ? $in['paths'] : [] as $p) {
            $p = is_string($p) ? trim($p) : '';
            if ($p === '') {
                continue;
            }
            if (! preg_match('#^/[A-Za-z0-9/_\-.%]*\*?$#', $p) || strlen($p) > 200) {
                throw new \InvalidArgumentException('Pages must be paths like /product/my-item, or /product/* for every product');
            }
            $paths[] = $p;
        }
        $paths = array_values(array_unique(array_slice($paths, 0, 30)));
        if ($mode === 'specific' && $paths === []) {
            throw new \InvalidArgumentException('Add at least one page, or choose "All pages" or "Home page only"');
        }
        $audience = in_array($in['audience'] ?? 'all', ['all', 'new', 'returning'], true) ? ($in['audience'] ?? 'all') : 'all';
        $trigger = in_array($in['trigger'] ?? 'delay', ['delay', 'scroll', 'exit'], true) ? ($in['trigger'] ?? 'delay') : 'delay';
        $value = is_numeric($in['trigger_value'] ?? null) ? (int) $in['trigger_value'] : ($trigger === 'scroll' ? 50 : 8);
        if ($trigger === 'delay') {
            $value = max(3, min(120, $value)); // never the instant the page opens
        } elseif ($trigger === 'scroll') {
            $value = max(10, min(95, $value));
        } else {
            $value = 0;
        }
        $freq = is_numeric($in['frequency_days'] ?? null) ? (int) $in['frequency_days'] : 7;
        $freq = in_array($freq, [0, 1, 3, 7, 14, 30], true) ? $freq : 7; // 0 = once per visit

        return ['pages_mode' => $mode, 'paths' => $paths, 'audience' => $audience, 'exclude_buyers' => ($in['exclude_buyers'] ?? false) === true,
            'trigger' => $trigger, 'trigger_value' => $value, 'frequency_days' => $freq];
    }

    /** A link a customer may be sent to: this site's path, or an http(s) address. */
    public static function cleanLink(mixed $v): ?string
    {
        $v = is_string($v) ? trim($v) : '';
        if ($v === '') {
            return null;
        }
        if (strlen($v) > 500 || (! str_starts_with($v, '/') && ! preg_match('#^https?://[^\s]+$#i', $v)) || str_starts_with($v, '//')) {
            throw new \InvalidArgumentException('The link must be a page of this site (like /product/my-item) or a full https:// address');
        }

        return $v;
    }

    /** Active popups (switched on, inside their dates), best priority first. */
    public static function active(): array
    {
        $now = now('UTC')->format('Y-m-d H:i:s');

        return DB::table('popups')->where('is_active', 1)
            ->where(fn ($q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now))
            ->where(fn ($q) => $q->whereNotNull('image_desktop')->orWhereNotNull('image_mobile'))
            ->orderByDesc('priority')->orderBy('created_at')->get()->all();
    }

    public static function shape(object $p): array
    {
        $r = json_decode((string) $p->rules, true);

        return ['id' => $p->id, 'name' => $p->name, 'image_desktop' => $p->image_desktop ?: $p->image_mobile, 'image_mobile' => $p->image_mobile ?: $p->image_desktop,
            'alt' => $p->alt_text ?: $p->name, 'link' => $p->link_url, 'blocked' => self::BLOCKED_PREFIXES] + (is_array($r) ? $r : []);
    }

    /** Counts one view, click or close for today. Unknown popups and events are ignored. */
    public static function count(string $popupId, string $event): void
    {
        if (! in_array($event, self::EVENTS, true) || ! Str::isUuid($popupId) || ! DB::table('popups')->where('id', $popupId)->exists()) {
            return;
        }
        $col = ['view' => 'views', 'click' => 'clicks', 'close' => 'closes'][$event];
        $day = now('Asia/Dhaka')->format('Y-m-d');
        DB::table('popup_stats')->insertOrIgnore(['id' => (string) Str::uuid(), 'popup_id' => $popupId, 'day' => $day, $col => 0]);
        DB::table('popup_stats')->where('popup_id', $popupId)->where('day', $day)->update([$col => DB::raw("$col + 1")]);
    }
}
