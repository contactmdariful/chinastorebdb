<?php

namespace App\Support\Orders;

/**
 * Where an order came from: a channel (facebook_ad, google_ad, …, messenger, whatsapp, call …) plus the ad's own tags.
 * Built only from the ad link's tags (utm_*, campaign/adset/ad ids), whether a click id was present, and the
 * referring site's host: nothing a visitor typed and no personal data.
 */
final class OrderSource
{
    /** Channels staff can pick for an order they type in. */
    public const MANUAL = ['messenger', 'whatsapp', 'call', 'comment', 'manual', 'other'];

    public const ALL = ['facebook_ad', 'facebook', 'instagram', 'google_ad', 'google', 'tiktok_ad', 'tiktok', 'youtube',
        'messenger', 'whatsapp', 'call', 'comment', 'email', 'sms', 'referral', 'direct', 'manual', 'other'];

    private const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'campaign_id', 'adset_id', 'ad_id'];

    /** Order columns for a storefront order. `$visit` is what the browser sent (tags, click flags, referrer host). */
    public static function fromVisit(mixed $visit, ?string $fbClickId = null): array
    {
        $v = is_array($visit) ? $visit : [];
        $out = [];
        foreach (self::TAGS as $k) {
            $isId = str_ends_with($k, '_id');
            $val = self::clean($v[$k] ?? null, $isId ? 40 : 200);
            $out[$k] = $isId && $val !== null && ! preg_match('/^\d{1,40}$/', $val) ? null : $val; // Meta ids are digits
        }
        // Many ads put Meta's ids straight into the utm tags (utm_campaign={{campaign.id}} …): use them as the ids.
        foreach (['campaign_id' => 'utm_campaign', 'adset_id' => 'utm_term', 'ad_id' => 'utm_content'] as $id => $tag) {
            if ($out[$id] === null && $out[$tag] !== null && preg_match('/^\d{6,40}$/', $out[$tag])) {
                $out[$id] = $out[$tag];
            }
        }
        $ref = self::clean($v['referrer'] ?? null, 120);
        $ref = $ref !== null ? strtolower(preg_replace('#^https?://|/.*$#', '', $ref)) : null;
        $out['src_referrer'] = $ref ?: null;
        $out['src_channel'] = self::channel($out, $fbClickId !== null || ! empty($v['fbclid']), ! empty($v['gclid']), ! empty($v['ttclid']), $ref);

        return $out;
    }

    /** Columns for an order staff typed in: the channel they picked (unknown → manual). */
    public static function manual(mixed $channel): array
    {
        $c = is_string($channel) && in_array($channel, self::MANUAL, true) ? $channel : 'manual';

        return ['src_channel' => $c];
    }

    public static function channel(array $t, bool $fb, bool $gclid, bool $ttclid, ?string $ref): string
    {
        $src = strtolower((string) ($t['utm_source'] ?? ''));
        $med = strtolower((string) ($t['utm_medium'] ?? ''));
        $paid = (bool) preg_match('/^(paid|cpc|ppc|ads?|paid_?social|cpm|sponsored)$/', $med) || ! empty($t['ad_id']) || ! empty($t['adset_id']);
        $isFb = (bool) preg_match('/^(facebook|fb|meta|ig|instagram|an|msg|messenger)$/', $src);
        if ($src === 'messenger' || $src === 'msg') {
            return 'messenger';
        }
        if ($src === 'whatsapp' || $src === 'wa') {
            return 'whatsapp';
        }
        if ($isFb) {
            return $paid || $fb ? 'facebook_ad' : (in_array($src, ['ig', 'instagram'], true) ? 'instagram' : 'facebook');
        }
        if ($gclid || ($src === 'google' && $paid)) {
            return 'google_ad';
        }
        if ($ttclid || ($src === 'tiktok' && $paid)) {
            return 'tiktok_ad';
        }
        if ($src !== '') {
            return match (true) {
                $src === 'google' => 'google', $src === 'tiktok' => 'tiktok', $src === 'youtube' => 'youtube',
                $src === 'email' || $med === 'email' => 'email', $src === 'sms' || $med === 'sms' => 'sms',
                default => 'other',
            };
        }
        if ($fb) {
            return 'facebook'; // a Facebook link without ad tags (a post, a share, or an ad link that carries no tags)
        }
        if ($ref) {
            return match (true) {
                (bool) preg_match('/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/', $ref) => str_contains($ref, 'messenger') ? 'messenger' : 'facebook',
                (bool) preg_match('/(^|\.)instagram\.com$/', $ref) => 'instagram',
                (bool) preg_match('/(^|\.)google\.[a-z.]+$/', $ref) => 'google',
                (bool) preg_match('/(^|\.)(youtube\.com|youtu\.be)$/', $ref) => 'youtube',
                (bool) preg_match('/(^|\.)tiktok\.com$/', $ref) => 'tiktok',
                (bool) preg_match('/(^|\.)(whatsapp\.com|wa\.me)$/', $ref) => 'whatsapp',
                default => 'referral',
            };
        }

        return 'direct';
    }

    /** Tags from an old order's saved checkout address (utm_* and fbclid only were kept there). */
    public static function fromUrl(?string $url, ?string $fbClickId): array
    {
        $q = [];
        if (is_string($url) && ($qs = parse_url($url, PHP_URL_QUERY))) {
            parse_str($qs, $q);
        }

        return self::fromVisit(array_filter($q, 'is_string'), $fbClickId);
    }

    private static function clean(mixed $v, int $max): ?string
    {
        if (! is_string($v) && ! is_int($v)) {
            return null;
        }
        $s = trim(preg_replace('/[\x00-\x1F\x7F]/u', '', (string) $v) ?? '');

        return $s === '' ? null : mb_substr($s, 0, $max);
    }
}
