<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * AI builder for landing pages (/functions/v1/landing-ai). Staff only.
 *  - status:                 anyone with landing.view: is the AI on, and what is left of today's / this month's limit
 *  - settings_get / _save / test: admin only. The Anthropic key is stored encrypted and is never sent back to the browser.
 *  - copy, rewrite, assist:  landing.manage, only when the AI is enabled and a key is saved
 * The model only ever writes TEXT (copy) or a short list of editing steps; the browser builds the page itself.
 * Only public product fields are sent to the model: never cost, stock, customers or orders.
 */
final class LandingAi extends EdgeFunction
{
    public const DEFAULT_MODEL = 'claude-sonnet-5-5';

    private const DEFAULTS = [
        'enabled' => false, 'model' => self::DEFAULT_MODEL, 'monthly_budget_usd' => 10.0, 'daily_limit' => 60,
        'in_per_mtok' => 3.0, 'out_per_mtok' => 15.0,
    ];

    /** Style fields the assistant may change (the same names the editor uses). */
    public const STYLE_KEYS = ['color', 'size', 'weight', 'align', 'italic', 'lineHeight', 'letterSpacing', 'bg', 'bgImage', 'overlay',
        'padT', 'padR', 'padB', 'padL', 'marT', 'marB', 'radius', 'borderW', 'borderColor', 'shadow', 'maxW', 'minH', 'hide', 'accent',
        'accentText', 'surface', 'cols', 'ratio', 'layout', 'opacity', 'gradA', 'gradB', 'gradC', 'gradAngle', 'gradType', 'textGrad',
        'anim', 'animDur', 'animDelay', 'loop', 'hover'];

    private const ICONS = ['Award', 'BadgeCheck', 'Banknote', 'Box', 'Check', 'CheckCircle2', 'Clock', 'Crown', 'Droplets', 'Feather', 'Flame',
        'Gem', 'Gift', 'Hand', 'Handshake', 'Heart', 'Home', 'Leaf', 'Lock', 'MapPin', 'Medal', 'Package', 'Percent', 'Phone', 'Recycle',
        'RefreshCcw', 'Rocket', 'Ruler', 'Shield', 'ShieldCheck', 'Smile', 'Sparkles', 'Star', 'Sun', 'Tag', 'ThumbsUp', 'Timer', 'Truck',
        'Wallet', 'Wand2', 'Wind', 'Wrench', 'Zap'];

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $b = is_array($b) ? $b : [];
            $action = (string) ($b['action'] ?? '');
            if ($deny = $this->denyUnlessStaff($request)) {
                return $deny;
            }
            $access = $request->user()->access();
            $uid = (string) $request->user()->id;
            $admin = $access->hasRole('admin', 'super_admin');

            if ($action === 'status') {
                return $access->can('landing.view') ? $this->json(['status' => $this->status()]) : $this->json(['error' => 'Not allowed'], 403);
            }
            if (in_array($action, ['settings_get', 'settings_save', 'test'], true)) {
                if (! $admin || ! $access->can('landing.manage')) {
                    return $this->json(['error' => 'Only an admin can change the AI settings'], 403);
                }

                return match ($action) {
                    'settings_get' => $this->json(['settings' => $this->settingsOut()]),
                    'settings_save' => $this->settingsSave($b),
                    default => $this->test($uid),
                };
            }
            if (! $access->can('landing.manage')) {
                return $this->json(['error' => 'You do not have permission for this'], 403);
            }
            if (! in_array($action, ['copy', 'rewrite', 'assist'], true)) {
                return $this->json(['error' => 'Invalid action'], 400);
            }
            if ($block = $this->blockedReason()) {
                return $this->json(['error' => $block], 429);
            }

            return match ($action) {
                'copy' => $this->copy($b, $uid),
                'rewrite' => $this->rewrite($b, $uid),
                default => $this->assist($b, $uid),
            };
        } catch (\RuntimeException $e) {
            return $this->json(['error' => $e->getMessage()], 502);
        } catch (\Throwable $e) {
            Log::error('LANDING_AI_E01', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error'], 500);
        }
    }

    // ---------------------------------------------------------------- settings

    private function stored(): array
    {
        $row = DB::table('landing_settings')->where('key', 'ai')->value('value');
        $saved = is_string($row) ? (json_decode($row, true) ?: []) : [];

        return array_replace(self::DEFAULTS, $saved);
    }

    private function apiKey(): ?string
    {
        $enc = $this->stored()['key_enc'] ?? null;
        if (! $enc) {
            return null;
        }
        try {
            return Crypt::decryptString($enc);
        } catch (\Throwable) {
            return null;
        }
    }

    private function usage(): array
    {
        $dhaka = now('Asia/Dhaka');
        $monthStart = $dhaka->copy()->startOfMonth()->utc()->format('Y-m-d H:i:s');
        $dayStart = $dhaka->copy()->startOfDay()->utc()->format('Y-m-d H:i:s');

        return [
            'month_spent_usd' => round(((int) DB::table('landing_ai_runs')->where('created_at', '>=', $monthStart)->sum('cost_micro')) / 1_000_000, 4),
            'runs_today' => (int) DB::table('landing_ai_runs')->where('created_at', '>=', $dayStart)->count(),
            'runs_month' => (int) DB::table('landing_ai_runs')->where('created_at', '>=', $monthStart)->count(),
        ];
    }

    /** For every staff member: is the AI usable, without any secret. */
    private function status(): array
    {
        $s = $this->stored();
        $u = $this->usage();

        return [
            'enabled' => (bool) $s['enabled'] && $this->apiKey() !== null,
            'configured' => $this->apiKey() !== null,
            'model' => $s['model'],
            'monthly_budget_usd' => (float) $s['monthly_budget_usd'],
            'daily_limit' => (int) $s['daily_limit'],
        ] + $u;
    }

    private function settingsOut(): array
    {
        $s = $this->stored();
        $key = $this->apiKey();

        return [
            'enabled' => (bool) $s['enabled'], 'model' => $s['model'], 'monthly_budget_usd' => (float) $s['monthly_budget_usd'],
            'daily_limit' => (int) $s['daily_limit'], 'in_per_mtok' => (float) $s['in_per_mtok'], 'out_per_mtok' => (float) $s['out_per_mtok'],
            'has_key' => $key !== null, 'key_hint' => $key ? '…'.substr($key, -4) : null,
        ] + $this->usage();
    }

    private function settingsSave(array $b): Response
    {
        $s = $this->stored();
        $in = is_array($b['settings'] ?? null) ? $b['settings'] : [];
        $newKey = trim((string) ($in['api_key'] ?? ''));
        if ($newKey !== '') {
            if (! preg_match('/^sk-ant-[A-Za-z0-9_\-]{20,300}$/', $newKey)) {
                return $this->json(['error' => 'That does not look like an Anthropic API key (it starts with sk-ant-)'], 422);
            }
            $s['key_enc'] = Crypt::encryptString($newKey);
        }
        if (! empty($in['clear_key'])) {
            unset($s['key_enc']);
            $s['enabled'] = false;
        }
        $model = trim((string) ($in['model'] ?? $s['model']));
        $s['model'] = preg_match('/^[A-Za-z0-9._\-]{3,60}$/', $model) ? $model : self::DEFAULT_MODEL;
        $s['monthly_budget_usd'] = max(0, min(100000, (float) ($in['monthly_budget_usd'] ?? $s['monthly_budget_usd'])));
        $s['daily_limit'] = max(0, min(100000, (int) ($in['daily_limit'] ?? $s['daily_limit'])));
        $s['in_per_mtok'] = max(0, min(1000, (float) ($in['in_per_mtok'] ?? $s['in_per_mtok'])));
        $s['out_per_mtok'] = max(0, min(1000, (float) ($in['out_per_mtok'] ?? $s['out_per_mtok'])));
        $s['enabled'] = ! empty($in['enabled']) && isset($s['key_enc']);
        DB::table('landing_settings')->updateOrInsert(['key' => 'ai'], ['value' => json_encode($s), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return $this->json(['settings' => $this->settingsOut()]);
    }

    private function test(string $uid): Response
    {
        if ($this->apiKey() === null) {
            return $this->json(['error' => 'Save an API key first'], 422);
        }
        [$text] = $this->claude('You are a connection test.', 'Reply with the single word OK.', 12, 'test', $uid);

        return $this->json(['ok' => true, 'reply' => mb_substr(trim($text), 0, 40)]);
    }

    private function blockedReason(): ?string
    {
        $s = $this->stored();
        if (! $s['enabled'] || $this->apiKey() === null) {
            return 'The AI builder is switched off. Add the API key in Landing Pages → Settings and enable it.';
        }
        $u = $this->usage();
        if ($s['daily_limit'] > 0 && $u['runs_today'] >= $s['daily_limit']) {
            return 'Today\'s AI limit is reached. It resets at midnight (Dhaka time), or raise the limit in Settings.';
        }
        if ($s['monthly_budget_usd'] > 0 && $u['month_spent_usd'] >= $s['monthly_budget_usd']) {
            return 'This month\'s AI budget is used up. Raise it in Settings to continue.';
        }

        return null;
    }

    // ---------------------------------------------------------------- the model

    /** One call. Returns [text, tokens in, tokens out]. Errors become short messages for staff; the key is never in them. */
    private function claude(string $system, string $user, int $maxTokens, string $kind, string $uid): array
    {
        $key = $this->apiKey();
        $s = $this->stored();
        if ($key === null) {
            throw new \RuntimeException('No API key saved');
        }
        @set_time_limit(75);
        $ok = false;
        $in = $out = 0;
        try {
            $res = Http::timeout(60)->connectTimeout(10)
                ->withHeaders(['x-api-key' => $key, 'anthropic-version' => '2023-06-01', 'content-type' => 'application/json'])
                ->post('https://api.anthropic.com/v1/messages', [
                    'model' => $s['model'], 'max_tokens' => $maxTokens, 'system' => $system,
                    'messages' => [['role' => 'user', 'content' => $user]],
                ]);
            $json = $res->json() ?: [];
            $in = (int) ($json['usage']['input_tokens'] ?? 0);
            $out = (int) ($json['usage']['output_tokens'] ?? 0);
            if (! $res->successful()) {
                throw new \RuntimeException($this->friendly($res->status(), (string) ($json['error']['message'] ?? '')));
            }
            $text = '';
            foreach (($json['content'] ?? []) as $part) {
                if (($part['type'] ?? '') === 'text') {
                    $text .= $part['text'];
                }
            }
            $ok = true;

            return [$text, $in, $out];
        } catch (\Illuminate\Http\Client\ConnectionException) {
            throw new \RuntimeException('Could not reach the AI service. Try again in a moment.');
        } finally {
            DB::table('landing_ai_runs')->insert([
                'id' => (string) Str::uuid(), 'user_id' => $uid ?: null, 'kind' => $kind, 'model' => $s['model'],
                'tokens_in' => $in, 'tokens_out' => $out, 'cost_micro' => (int) round($in * (float) $s['in_per_mtok'] + $out * (float) $s['out_per_mtok']),
                'ok' => $ok ? 1 : 0, 'created_at' => now('UTC')->format('Y-m-d H:i:s'),
            ]);
        }
    }

    private function friendly(int $status, string $msg): string
    {
        return match (true) {
            $status === 401 => 'The API key was rejected. Check it in Settings.',
            $status === 403 => 'This API key is not allowed to use that model.',
            $status === 404 => 'The model name is not available for this key. Check the model in Settings.',
            $status === 429 => 'The AI service is busy or your API limit is reached. Try again shortly.',
            $status === 529 || $status >= 500 => 'The AI service is overloaded. Try again in a minute.',
            stripos($msg, 'credit') !== false => 'The Anthropic account has no credit left.',
            default => 'The AI service refused the request ('.$status.').',
        };
    }

    /** The first {...} in the answer, as an array. */
    private function parseJson(string $text): array
    {
        $a = strpos($text, '{');
        $z = strrpos($text, '}');
        $arr = ($a !== false && $z !== false && $z > $a) ? json_decode(substr($text, $a, $z - $a + 1), true) : null;
        if (! is_array($arr)) {
            throw new \RuntimeException('The AI answer could not be read. Please try again.');
        }

        return $arr;
    }

    private static function clean(mixed $v, int $max): string
    {
        return mb_substr(trim(strip_tags((string) (is_scalar($v) ? $v : ''))), 0, $max);
    }

    /** Public product facts only. */
    private function productFacts(?string $id): string
    {
        if (! $id) {
            return 'No product chosen: write general copy.';
        }
        $p = DB::table('products')->where('id', $id)->where('is_active', 1)->first();
        if (! $p) {
            return 'No product chosen: write general copy.';
        }
        $desc = trim(strip_tags((string) ($p->short_description ?? '').' '.(string) ($p->description_en ?? '')));
        $lines = ['Name: '.self::clean($p->name_en, 200), 'Price: '.(float) $p->price.' BDT'];
        if ($p->compare_price !== null && (float) $p->compare_price > (float) $p->price) {
            $lines[] = 'Regular price: '.(float) $p->compare_price.' BDT';
        }
        if ($desc !== '') {
            $lines[] = 'Description: '.mb_substr(preg_replace('/\s+/', ' ', $desc) ?? '', 0, 1800);
        }

        return implode("\n", $lines);
    }

    private const RULES = <<<'TXT'
You write landing page copy for a Bangladeshi cash-on-delivery online shop.
- Write in simple, natural, everyday spoken Bangla (Bengali script) unless told otherwise. Short sentences. Friendly, honest.
- Use only the product facts you are given. Never invent features, materials, certifications, awards, numbers, customer counts, reviews, prices or discounts.
- Never promise cures, guaranteed results, "100%" claims or anything medical. Do not mention Facebook/Meta.
- You may use the placeholders {name}, {price} and {compare} where the product name or prices belong; the page fills them in.
- Plain text only: no HTML, no markdown, no emojis unless they fit naturally (at most one per field).
- Answer with ONE JSON object and nothing else.
TXT;

    // ---------------------------------------------------------------- copy

    private function copy(array $b, string $uid): Response
    {
        $part = ($b['part'] ?? 'a') === 'b' ? 'b' : 'a';
        $brief = self::clean($b['brief'] ?? '', 1200);
        $tone = self::clean($b['tone'] ?? '', 60);
        $facts = $this->productFacts(($b['product_id'] ?? null) ?: null);
        $icons = implode(', ', self::ICONS);
        $ask = $part === 'a'
            ? <<<TXT
Return JSON with these keys:
"headline" (max 60 chars, the main promise), "subheadline" (max 140), "badge" (max 24, a small label above the headline),
"benefits": 4 to 6 objects {"icon": one of [$icons], "title" (max 30), "text" (max 90)},
"features": 3 or 4 objects {"title" (max 40), "text" (max 120)},
"cta" (button text, max 20), "offer_line" (max 80, mentions {price} if natural), "urgency_line" (max 80, honest, no fake counts),
"trust": 3 or 4 short strings (max 28 each) such as delivery or return facts that are true for cash-on-delivery shopping in Bangladesh.
TXT
            : <<<'TXT'
Return JSON with these keys:
"steps": 3 objects {"title" (max 30), "text" (max 90)} showing how to order or how to use the product,
"faq": 5 or 6 objects {"q" (max 90), "a" (max 220)} with real questions a buyer would ask (delivery, payment on delivery, quality, return),
"closing_title" (max 60), "closing_text" (max 140),
"seo_title" (max 60), "seo_description" (max 150).
Do not write customer reviews.
TXT;
        $user = "Product facts:\n{$facts}\n\nSeller's notes (offer, audience): ".($brief !== '' ? $brief : 'none')."\nTone: ".($tone !== '' ? $tone : 'friendly and trustworthy')."\n\n{$ask}";
        [$text] = $this->claude(self::RULES, $user, 1800, 'copy', $uid);
        $raw = $this->parseJson($text);

        $str = fn ($k, $n) => self::clean($raw[$k] ?? '', $n);
        $list = function (string $k, int $max, callable $map) use ($raw): array {
            $out = [];
            foreach (array_slice(is_array($raw[$k] ?? null) ? $raw[$k] : [], 0, $max) as $it) {
                if (is_array($it)) {
                    $out[] = $map($it);
                } elseif (is_string($it)) {
                    $out[] = $map(['_' => $it]);
                }
            }

            return $out;
        };
        $copy = $part === 'a' ? [
            'headline' => $str('headline', 80), 'subheadline' => $str('subheadline', 200), 'badge' => $str('badge', 40),
            'benefits' => $list('benefits', 6, fn ($i) => ['icon' => in_array($i['icon'] ?? '', self::ICONS, true) ? $i['icon'] : 'Sparkles', 'title' => self::clean($i['title'] ?? '', 50), 'text' => self::clean($i['text'] ?? '', 140)]),
            'features' => $list('features', 4, fn ($i) => ['title' => self::clean($i['title'] ?? '', 60), 'text' => self::clean($i['text'] ?? '', 180)]),
            'cta' => $str('cta', 30), 'offer_line' => $str('offer_line', 120), 'urgency_line' => $str('urgency_line', 120),
            'trust' => $list('trust', 4, fn ($i) => self::clean($i['_'] ?? '', 40)),
        ] : [
            'steps' => $list('steps', 3, fn ($i) => ['title' => self::clean($i['title'] ?? '', 50), 'text' => self::clean($i['text'] ?? '', 140)]),
            'faq' => $list('faq', 6, fn ($i) => ['q' => self::clean($i['q'] ?? '', 140), 'a' => self::clean($i['a'] ?? '', 320)]),
            'closing_title' => $str('closing_title', 90), 'closing_text' => $str('closing_text', 200),
            'seo_title' => $str('seo_title', 70), 'seo_description' => $str('seo_description', 170),
        ];

        return $this->json(['part' => $part, 'copy' => $copy]);
    }

    // ---------------------------------------------------------------- rewrite

    private function rewrite(array $b, string $uid): Response
    {
        $text = self::clean($b['text'] ?? '', 2000);
        $instr = self::clean($b['instruction'] ?? '', 300);
        if ($text === '' || $instr === '') {
            return $this->json(['error' => 'Choose some text and say what to change'], 422);
        }
        $facts = $this->productFacts(($b['product_id'] ?? null) ?: null);
        $user = "Product facts:\n{$facts}\n\nCurrent text:\n{$text}\n\nChange it like this: {$instr}\nKeep roughly the same length unless asked otherwise. Keep any {name}, {price}, {compare} placeholders.\nReturn JSON: {\"text\": \"...\"}";
        [$out] = $this->claude(self::RULES, $user, 900, 'rewrite', $uid);
        $new = self::clean($this->parseJson($out)['text'] ?? '', 2000);
        if ($new === '') {
            throw new \RuntimeException('The AI answer was empty. Please try again.');
        }

        return $this->json(['text' => $new]);
    }

    // ---------------------------------------------------------------- assistant

    private function assist(array $b, string $uid): Response
    {
        $instr = self::clean($b['instruction'] ?? '', 600);
        $outline = json_encode($b['outline'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($instr === '' || ! is_string($outline) || strlen($outline) > 60_000) {
            return $this->json(['error' => 'Write what you want changed'], 422);
        }
        $selected = self::clean($b['selected'] ?? '', 60);
        $keys = implode(', ', self::STYLE_KEYS);
        $system = <<<TXT
You edit a landing page in a visual builder by returning editing steps. You never write HTML or code.
The page outline lists sections and widgets with their ids, types, main text and current style.
Return ONE JSON object: {"summary": "one short sentence in the language the user wrote", "ops": [ ... ]} with at most 25 ops. Each op is one of:
 {"op":"style","id":"<node id>","device":"desktop"|"tablet"|"mobile","patch":{<style fields>}}   (device "desktop" is the base look; tablet/mobile only override it)
 {"op":"props","id":"<widget id>","patch":{<content fields such as text, label, url>}}
 {"op":"remove","id":"<node id>"}
 {"op":"move_section","id":"<section id>","to":<new position, 0 = top>}
 {"op":"duplicate","id":"<node id>"}
Style fields allowed: $keys.
Sizes are numbers (px, or a plain number for weight/opacity 0-1); colours are #rrggbb; align is left|center|right; hide is true|false.
Only use ids from the outline. If the request cannot be done with these ops, return {"summary":"…why…","ops":[]}. Be conservative: change only what was asked.
TXT;
        $user = "Page outline (JSON):\n{$outline}\n\nSelected item id: ".($selected ?: 'none')."\n\nRequest: {$instr}";
        [$text] = $this->claude($system, $user, 1800, 'assist', $uid);
        $raw = $this->parseJson($text);

        $ops = [];
        foreach (array_slice(is_array($raw['ops'] ?? null) ? $raw['ops'] : [], 0, 25) as $o) {
            if (! is_array($o) || ! is_string($o['op'] ?? null) || ! is_string($o['id'] ?? null) || strlen($o['id']) > 60) {
                continue;
            }
            $id = $o['id'];
            switch ($o['op']) {
                case 'style':
                    $dev = in_array($o['device'] ?? 'desktop', ['desktop', 'tablet', 'mobile'], true) ? ($o['device'] ?? 'desktop') : 'desktop';
                    $patch = [];
                    foreach ((is_array($o['patch'] ?? null) ? $o['patch'] : []) as $k => $v) {
                        if (in_array($k, self::STYLE_KEYS, true) && (is_numeric($v) || is_bool($v) || (is_string($v) && mb_strlen($v) <= 200 && ! str_contains($v, '<')))) {
                            $patch[$k] = $v;
                        }
                    }
                    if ($patch) {
                        $ops[] = ['op' => 'style', 'id' => $id, 'device' => $dev, 'patch' => $patch];
                    }
                    break;
                case 'props':
                    $patch = [];
                    foreach ((is_array($o['patch'] ?? null) ? $o['patch'] : []) as $k => $v) {
                        if (is_string($k) && strlen($k) <= 40 && (is_numeric($v) || is_bool($v) || (is_string($v) && mb_strlen($v) <= 2000 && ! str_contains($v, '<')))) {
                            $patch[$k] = $v;
                        }
                    }
                    if ($patch) {
                        $ops[] = ['op' => 'props', 'id' => $id, 'patch' => $patch];
                    }
                    break;
                case 'move_section':
                    $ops[] = ['op' => 'move_section', 'id' => $id, 'to' => max(0, min(200, (int) ($o['to'] ?? 0)))];
                    break;
                case 'remove':
                case 'duplicate':
                    $ops[] = ['op' => $o['op'], 'id' => $id];
                    break;
            }
        }

        return $this->json(['summary' => self::clean($raw['summary'] ?? '', 300), 'ops' => $ops]);
    }
}
