<?php

namespace App\Support\Theme;

use Illuminate\Support\Facades\DB;

/**
 * The storefront theme (Admin → Settings → Theme) as CSS variables, built on the server so every page paints
 * with the real colours from its first frame. Before, the app applied them after it had downloaded and fetched
 * the settings, so each visit showed the built-in colours first and the saved ones a moment later.
 * Mirrors applyTheme() in frontend/src/hooks/useThemeSettings.ts: keep the two in step.
 */
final class ThemeCss
{
    private const DEFAULTS = [
        'primary' => '24 85% 50%', 'secondary' => '230 40% 16%', 'accent' => '38 92% 50%', 'background' => '210 20% 98%',
        'foreground' => '230 40% 14%', 'muted' => '214 20% 95%', 'card' => '0 0% 100%', 'border' => '214 18% 90%',
        'fontFamily' => 'Inter', 'headingFont' => 'Inter',
    ];

    /** The saved theme merged over the defaults. */
    public static function config(): array
    {
        $raw = DB::table('site_settings')->where('key', 'theme_config')->value('value');
        $saved = is_string($raw) ? json_decode($raw, true) : (is_array($raw) ? $raw : null);

        return array_merge(self::DEFAULTS, ['darkMode' => false], is_array($saved) ? $saved : []);
    }

    public static function css(?array $c = null): string
    {
        $c ??= self::config();
        $hsl = fn ($v, string $key) => is_string($v) && preg_match('/^[0-9.\s%]{3,40}$/', $v) ? trim($v) : self::DEFAULTS[$key];
        $font = fn ($v, string $key) => is_string($v) && preg_match('/^[\p{L}\p{N} _-]{1,60}$/u', $v) ? $v : self::DEFAULTS[$key];
        $p = $hsl($c['primary'], 'primary');
        $vars = [
            '--primary' => $p, '--primary-foreground' => '0 0% 100%', '--secondary' => $hsl($c['secondary'], 'secondary'),
            '--secondary-foreground' => '210 15% 95%', '--accent' => $hsl($c['accent'], 'accent'), '--accent-foreground' => '0 0% 100%',
            '--background' => $hsl($c['background'], 'background'), '--foreground' => $hsl($c['foreground'], 'foreground'),
            '--muted' => $hsl($c['muted'], 'muted'), '--card' => $hsl($c['card'], 'card'), '--border' => $hsl($c['border'], 'border'),
            '--ring' => $p, '--input' => $hsl($c['border'], 'border'),
            '--font-body' => "'".$font($c['fontFamily'], 'fontFamily')."', 'ZB Digits', 'Hind Siliguri', system-ui, sans-serif",
            '--font-heading' => "'".$font($c['headingFont'], 'headingFont')."', 'ZB Digits', 'Hind Siliguri', system-ui, sans-serif",
        ];
        $out = '';
        foreach ($vars as $k => $v) {
            $out .= $k.':'.$v.';';
        }

        // html:root is more specific than the stylesheet's own :root and .dark blocks, like the inline style the app sets.
        return 'html:root{'.$out.'}';
    }

    public static function dark(?array $c = null): bool
    {
        return (($c ?? self::config())['darkMode'] ?? false) === true;
    }
}
