<?php

namespace App\Functions;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Landing pages (/functions/v1/landing-pages).
 *  - public:  get (live page by slug, plus its product and the public settings), home (the page chosen for "/"),
 *             view (count a visit)
 *  - landing.view:   list, load, revisions, revision, blocks_list, stats, settings_get
 *  - landing.manage: save, home_set, delete (to trash), restore, purge, duplicate, block_save, block_delete, settings_save, ab_save
 * A page is live when it is published, or scheduled and its time has come. Trashed pages are never live.
 * A page is a list of blocks (content JSON) or pasted HTML. Nothing here touches orders, tracking or the product itself.
 */
final class LandingPages extends EdgeFunction
{
    private const MAX_CONTENT = 600_000;

    private const MAX_HTML = 900_000;

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        try {
            $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $b = is_array($b) ? $b : [];
            $action = (string) ($b['action'] ?? '');

            if ($action === 'get') {
                return $this->get($request, (string) ($b['slug'] ?? ''));
            }
            if ($action === 'home') {
                $slug = self::homeSlug();

                return $this->json(($slug !== null ? $this->publicPayload($slug) : null) ?? ['page' => null]);
            }
            if ($action === 'view') {
                return $this->view((string) ($b['slug'] ?? ''));
            }
            if ($deny = $this->denyUnlessStaff($request)) {
                return $deny;
            }
            $manage = ['save', 'delete', 'restore', 'purge', 'duplicate', 'home_set', 'block_save', 'block_delete', 'settings_save', 'ab_save'];
            $need = in_array($action, $manage, true) ? 'landing.manage' : 'landing.view';
            if (! $request->user()->access()->can($need)) {
                return $this->json(['error' => 'You do not have permission for this'], 403);
            }
            $uid = (string) $request->user()->id;

            return match ($action) {
                'list' => $this->json(['pages' => $this->list(! empty($b['trash'])), 'home_id' => self::homeId()]),
                'home_set' => $this->homeSet((string) ($b['id'] ?? '')),
                'load' => $this->load((string) ($b['id'] ?? '')),
                'save' => $this->save($b, $uid),
                'delete' => $this->trash((string) ($b['id'] ?? ''), true),
                'restore' => $this->trash((string) ($b['id'] ?? ''), false),
                'purge' => $this->purge((string) ($b['id'] ?? '')),
                'duplicate' => $this->duplicate((string) ($b['id'] ?? '')),
                'revisions' => $this->revisions((string) ($b['id'] ?? '')),
                'revision' => $this->revision((string) ($b['revision_id'] ?? '')),
                'blocks_list' => $this->json(['blocks' => $this->blocks()]),
                'block_save' => $this->blockSave($b, $uid),
                'block_delete' => $this->blockDelete((string) ($b['id'] ?? '')),
                'stats' => $this->stats((int) ($b['days'] ?? 30)),
                'settings_get' => $this->json(['settings' => $this->settings()]),
                'settings_save' => $this->settingsSave($b),
                'ab_save' => $this->abSave((string) ($b['id'] ?? ''), (string) ($b['ab_slug'] ?? ''), (int) ($b['ab_share'] ?? 50)),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('LANDING_PAGES_E01', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error'], 500);
        }
    }

    private function isStaff(Request $request): bool
    {
        $u = $request->user();

        return $u && array_intersect($u->access()->roles, self::STAFF_ROLES) !== [];
    }

    private function get(Request $request, string $slug): Response
    {
        $p = DB::table('landing_pages')->where('slug', $slug)->first();
        if (! $p || (! self::isLive($p) && ! $this->isStaff($request))) {
            return $this->json(['error' => 'Not found'], 404);
        }

        return $this->json([
            'page' => $this->shape($p, true),
            'product' => $this->product($p->product_id),
            'products' => $this->packages($p),
            'settings' => $this->publicSettings(),
        ]);
    }

    /** What `get` returns, for a live page only (no staff preview): the server hands it to the browser inside the HTML. */
    public function publicPayload(string $slug): ?array
    {
        $p = DB::table('landing_pages')->where('slug', $slug)->first();
        if (! $p || ! self::isLive($p)) {
            return null;
        }

        return [
            'page' => $this->shape($p, true),
            'product' => $this->product($p->product_id),
            'products' => $this->packages($p),
            'settings' => $this->publicSettings(),
        ];
    }

    private function view(string $slug): Response
    {
        $p = DB::table('landing_pages')->where('slug', $slug)->first();
        if ($p && self::isLive($p)) {
            DB::table('landing_pages')->where('id', $p->id)->increment('views');
            $day = now('Asia/Dhaka')->toDateString();
            $n = DB::table('landing_page_views')->where('page_id', $p->id)->where('day', $day)->increment('views');
            if (! $n) {
                try {
                    DB::table('landing_page_views')->insert(['page_id' => $p->id, 'day' => $day, 'views' => 1]);
                } catch (\Throwable) {
                    DB::table('landing_page_views')->where('page_id', $p->id)->where('day', $day)->increment('views');
                }
            }
        }

        return $this->json(['ok' => true]);
    }

    /** The page chosen in the admin for the main domain "/", whether or not it is live now. */
    public static function homeId(): ?string
    {
        $raw = DB::table('landing_settings')->where('key', 'home')->value('value');
        $v = is_string($raw) ? json_decode($raw, true) : null;
        $id = is_array($v) ? ($v['page_id'] ?? null) : null;

        return is_string($id) && $id !== '' ? $id : null;
    }

    /** The slug "/" shows: the chosen page while it is live, else null. */
    public static function homeSlug(): ?string
    {
        $id = self::homeId();
        $p = $id !== null ? DB::table('landing_pages')->where('id', $id)->first() : null;

        return $p && self::isLive($p) ? (string) $p->slug : null;
    }

    /** An empty id clears the choice. Only a live page can be chosen, so "/" never goes blank by mistake. */
    private function homeSet(string $id): Response
    {
        if ($id !== '') {
            $p = DB::table('landing_pages')->where('id', $id)->first();
            if (! $p) {
                return $this->json(['error' => 'Not found'], 404);
            }
            if (! self::isLive($p)) {
                return $this->json(['error' => 'Publish the page first'], 422);
            }
        }
        DB::table('landing_settings')->updateOrInsert(['key' => 'home'], ['value' => json_encode(['page_id' => $id]), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return $this->json(['home_id' => $id !== '' ? $id : null]);
    }

    /** Published, or scheduled and due, and not in the trash. */
    public static function isLive(object $p): bool
    {
        if ($p->deleted_at ?? null) {
            return false;
        }
        if ($p->status === 'published') {
            return true;
        }

        return $p->status === 'scheduled' && $p->publish_at && $p->publish_at <= now('UTC')->format('Y-m-d H:i:s');
    }

    /** Only what a visitor may see of the product: no cost, no stock counts, no staff fields. */
    private function product(?string $id): ?array
    {
        if (! $id) {
            return null;
        }
        $p = DB::table('products')->where('id', $id)->where('is_active', 1)->first();
        if (! $p) {
            return null;
        }
        $img = DB::table('product_images')->where('product_id', $id)->orderBy('sort_order')->limit(8)->pluck('image_url')->all();

        return [
            'id' => $p->id,
            'slug' => $p->slug ?? null,
            'name_en' => $p->name_en,
            'price' => (float) $p->price,
            'compare_price' => $p->compare_price !== null ? (float) $p->compare_price : null,
            'quantity_tiers' => is_string($p->quantity_tiers ?? null) ? json_decode($p->quantity_tiers, true) : ($p->quantity_tiers ?? []),
            'images' => $img,
            'in_stock' => true,
        ];
    }

    /**
     * Products the buyer chooses between on one page: the page's product first, then content.productIds in order.
     * Inactive or deleted ones are left out; fewer than two means there is nothing to choose.
     */
    private function packages(object $p): array
    {
        $content = is_string($p->content ?? null) ? json_decode($p->content, true) : null;
        $extra = is_array($content['productIds'] ?? null) ? $content['productIds'] : [];
        $ids = array_slice(array_values(array_unique(array_filter([$p->product_id, ...$extra], fn ($v) => is_string($v) && $v !== ''))), 0, 10);
        $list = array_values(array_filter(array_map(fn ($id) => $this->product($id), $ids)));

        return count($list) > 1 ? $list : [];
    }

    private function shape(object $p, bool $full): array
    {
        $out = [
            'id' => $p->id, 'slug' => $p->slug, 'title' => $p->title, 'product_id' => $p->product_id,
            'template_key' => $p->template_key, 'mode' => $p->mode, 'status' => $p->status,
            'seo_title' => $p->seo_title, 'seo_description' => $p->seo_description, 'og_image' => $p->og_image,
            'noindex' => (bool) $p->noindex, 'views' => (int) $p->views, 'updated_at' => $p->updated_at,
            'publish_at' => $p->publish_at ? str_replace(' ', 'T', $p->publish_at).'Z' : null,
            'deleted_at' => $p->deleted_at ?? null, 'live' => self::isLive($p),
        ];
        if (! $full) {
            $out['ab_slug'] = $p->ab_slug ?? null;
            $out['ab_share'] = (int) ($p->ab_share ?? 50);
        }
        if ($full) {
            $c = $p->content;
            $out['content'] = is_string($c) ? (json_decode($c, true) ?: new \stdClass) : ($c ?? new \stdClass);
            $out['custom_html'] = $p->custom_html;
            $out['custom_css'] = $p->custom_css;
        }

        return $out;
    }

    private function list(bool $trash): array
    {
        $q = DB::table('landing_pages');
        $trash ? $q->whereNotNull('deleted_at') : $q->whereNull('deleted_at');

        return $q->orderByDesc('updated_at')->get()->map(fn ($p) => $this->shape($p, false))->all();
    }

    private function load(string $id): Response
    {
        // The editor's address shows the page's slug (/admin/landing-pages/shoe-rack); old links with the id still work.
        $p = DB::table('landing_pages')->where(preg_match('/^[0-9a-f-]{36}$/i', $id) ? 'id' : 'slug', $id)->first();

        return $p ? $this->json(['page' => $this->shape($p, true)]) : $this->json(['error' => 'Not found'], 404);
    }

    private function save(array $b, string $uid = ''): Response
    {
        $title = trim((string) ($b['title'] ?? ''));
        if ($title === '' || mb_strlen($title) > 200) {
            return $this->json(['error' => 'Title is required'], 422);
        }
        $slug = Str::slug((string) ($b['slug'] ?? ''), '-') ?: Str::slug($title, '-');
        $slug = $slug !== '' ? substr($slug, 0, 120) : 'page-'.Str::lower(Str::random(6));
        $reserved = ['admin', 'shop', 'cart', 'checkout', 'account', 'product', 'api', 'functions', 'storage', 'lp'];
        if (in_array($slug, $reserved, true)) {
            return $this->json(['error' => 'This address is reserved'], 422);
        }
        $mode = ($b['mode'] ?? 'builder') === 'html' ? 'html' : 'builder';
        $status = in_array($b['status'] ?? 'draft', ['published', 'scheduled'], true) ? $b['status'] : 'draft';
        $publishAt = null;
        if ($status === 'scheduled') {
            try {
                $publishAt = \Carbon\Carbon::parse((string) ($b['publish_at'] ?? ''))->utc()->format('Y-m-d H:i:s');
            } catch (\Throwable) {
                return $this->json(['error' => 'Choose a valid date and time to publish'], 422);
            }
        }
        $css = self::cleanCss((string) ($b['custom_css'] ?? ''));
        $content = $b['content'] ?? new \stdClass;
        $contentJson = json_encode($content, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $html = (string) ($b['custom_html'] ?? '');
        if (strlen($contentJson) > self::MAX_CONTENT || strlen($html) > self::MAX_HTML) {
            return $this->json(['error' => 'Page is too large'], 413);
        }
        $productId = ($b['product_id'] ?? null) ?: null;
        if ($productId && ! DB::table('products')->where('id', $productId)->exists()) {
            return $this->json(['error' => 'Product not found'], 422);
        }
        $now = now('UTC')->format('Y-m-d H:i:s');
        $row = [
            'slug' => $slug, 'title' => $title, 'product_id' => $productId,
            'template_key' => substr((string) ($b['template_key'] ?? 'classic'), 0, 40),
            'mode' => $mode, 'status' => $status, 'publish_at' => $publishAt, 'content' => $contentJson,
            'custom_html' => $html !== '' ? $html : null, 'custom_css' => $css !== '' ? $css : null,
            'seo_title' => substr((string) ($b['seo_title'] ?? ''), 0, 200) ?: null,
            'seo_description' => substr((string) ($b['seo_description'] ?? ''), 0, 400) ?: null,
            'og_image' => substr((string) ($b['og_image'] ?? ''), 0, 500) ?: null,
            'noindex' => ! empty($b['noindex']) ? 1 : 0, 'updated_at' => $now,
        ];
        $id = (string) ($b['id'] ?? '');
        $clash = DB::table('landing_pages')->where('slug', $slug)->when($id !== '', fn ($q) => $q->where('id', '!=', $id))->exists();
        if ($clash) {
            return $this->json(['error' => 'This address is already used by another page'], 409);
        }
        if ($id !== '' && DB::table('landing_pages')->where('id', $id)->exists()) {
            DB::table('landing_pages')->where('id', $id)->update($row);
        } else {
            $id = (string) Str::uuid();
            DB::table('landing_pages')->insert($row + ['id' => $id, 'created_at' => $now]);
        }
        $this->snapshot($id, $row, $uid, $now);

        return $this->load($id);
    }

    private function trash(string $id, bool $to): Response
    {
        DB::table('landing_pages')->where('id', $id)->update(['deleted_at' => $to ? now('UTC')->format('Y-m-d H:i:s') : null]);

        return $this->json(['ok' => true]);
    }

    /** Permanent delete: only from the trash. */
    private function purge(string $id): Response
    {
        $n = DB::table('landing_pages')->where('id', $id)->whereNotNull('deleted_at')->delete();
        if ($n) {
            DB::table('landing_page_revisions')->where('page_id', $id)->delete();
            DB::table('landing_page_views')->where('page_id', $id)->delete();
        }

        return $this->json(['ok' => (bool) $n]);
    }

    /** CSS typed by staff for one page: no imports, no script-like values, cannot close the style tag. */
    public static function cleanCss(string $css): string
    {
        $css = mb_substr($css, 0, 40_000);
        $css = preg_replace('/<\/?\s*style[^>]*>/i', '', $css) ?? '';
        $css = preg_replace('/@import[^;]*;?/i', '', $css) ?? '';
        $css = preg_replace('/(expression\s*\(|javascript\s*:|behavior\s*:|-moz-binding)/i', '', $css) ?? '';

        return trim(str_replace(['<', '>'], '', $css));
    }

    private function snapshot(string $id, array $row, string $uid, string $now): void
    {
        $hash = md5(($row['content'] ?? '').'|'.($row['custom_html'] ?? '').'|'.($row['custom_css'] ?? '').'|'.$row['title']);
        // unchanged since the newest save (several saves can share one second, so compare with all of them)
        $newest = DB::table('landing_page_revisions')->where('page_id', $id)->max('created_at');
        if ($newest && DB::table('landing_page_revisions')->where('page_id', $id)->where('created_at', $newest)->where('hash', $hash)->exists()) {
            return;
        }
        DB::table('landing_page_revisions')->insert([
            'id' => (string) Str::uuid(), 'page_id' => $id, 'title' => $row['title'], 'status' => $row['status'], 'hash' => $hash,
            'content' => $row['content'], 'custom_html' => $row['custom_html'], 'custom_css' => $row['custom_css'],
            'created_by' => $uid !== '' ? $uid : null, 'created_at' => $now,
        ]);
        $old = DB::table('landing_page_revisions')->where('page_id', $id)->orderByDesc('created_at')->skip(25)->take(100)->pluck('id')->all();
        if ($old) {
            DB::table('landing_page_revisions')->whereIn('id', $old)->delete();
        }
    }

    private function revisions(string $id): Response
    {
        $rows = DB::table('landing_page_revisions as r')->leftJoin('users as u', 'u.id', '=', 'r.created_by')
            ->where('r.page_id', $id)->orderByDesc('r.created_at')->limit(25)
            ->get(['r.id', 'r.title', 'r.status', 'r.created_at', 'u.email']);

        return $this->json(['revisions' => $rows->map(fn ($r) => [
            'id' => $r->id, 'title' => $r->title, 'status' => $r->status,
            'created_at' => str_replace(' ', 'T', $r->created_at).'Z', 'by' => $r->email,
        ])->all()]);
    }

    private function revision(string $id): Response
    {
        $r = DB::table('landing_page_revisions')->where('id', $id)->first();
        if (! $r) {
            return $this->json(['error' => 'Not found'], 404);
        }
        $c = $r->content;

        return $this->json(['revision' => [
            'id' => $r->id, 'title' => $r->title,
            'content' => is_string($c) ? (json_decode($c, true) ?: new \stdClass) : new \stdClass,
            'custom_html' => $r->custom_html, 'custom_css' => $r->custom_css,
        ]]);
    }

    private function blocks(): array
    {
        return DB::table('landing_blocks')->orderByDesc('created_at')->get()->map(fn ($r) => [
            'id' => $r->id, 'name' => $r->name, 'section' => json_decode($r->section, true), 'created_at' => $r->created_at,
        ])->all();
    }

    private function blockSave(array $b, string $uid): Response
    {
        $name = trim((string) ($b['name'] ?? ''));
        $section = json_encode($b['section'] ?? null, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($name === '' || mb_strlen($name) > 120 || ! is_array($b['section'] ?? null) || strlen($section) > 200_000) {
            return $this->json(['error' => 'Give the block a name and choose a section'], 422);
        }
        DB::table('landing_blocks')->insert(['id' => (string) Str::uuid(), 'name' => $name, 'section' => $section,
            'created_by' => $uid ?: null, 'created_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return $this->json(['blocks' => $this->blocks()]);
    }

    private function blockDelete(string $id): Response
    {
        DB::table('landing_blocks')->where('id', $id)->delete();

        return $this->json(['blocks' => $this->blocks()]);
    }

    /**
     * Per page: visits and orders in the last N days (0 = all time).
     * An order belongs to a page when it was placed on it (orders.landing_slug) or, for older orders, the address it came from is that page's /lp/<slug>.
     */
    /**
     * Starts, changes or stops (empty slug) an A/B test on page `id`: `share` % of its new visitors see page `slug`.
     * The other page must exist, not be in the trash, not be this page, and not run a test of its own.
     */
    private function abSave(string $id, string $slug, int $share): Response
    {
        $p = DB::table('landing_pages')->where('id', $id)->whereNull('deleted_at')->first();
        if (! $p) {
            return $this->json(['error' => 'Page not found'], 404);
        }
        if ($slug === '') {
            DB::table('landing_pages')->where('id', $id)->update(['ab_slug' => null, 'ab_started_at' => null]);

            return $this->json(['ok' => true]);
        }
        $b = DB::table('landing_pages')->where('slug', $slug)->whereNull('deleted_at')->first();
        if (! $b || $b->id === $p->id) {
            return $this->json(['error' => 'Choose another page to test against'], 422);
        }
        if (! empty($b->ab_slug)) {
            return $this->json(['error' => 'That page runs its own test; stop it first'], 422);
        }
        if (DB::table('landing_pages')->where('ab_slug', $p->slug)->whereNull('deleted_at')->exists()) {
            return $this->json(['error' => 'This page is already the second page of another test'], 422);
        }
        $share = max(10, min(90, $share));
        $restart = ($p->ab_slug ?? null) !== $slug;
        DB::table('landing_pages')->where('id', $id)->update(['ab_slug' => $slug, 'ab_share' => $share]
            + ($restart ? ['ab_started_at' => now('UTC')->format('Y-m-d H:i:s')] : []));

        return $this->json(['ok' => true]);
    }

    /** For /lp/{slug}: the page this visitor is sent to by a running test, or null to show the page itself. */
    public static function abTarget(object $page): ?string
    {
        if (empty($page->ab_slug) || ! self::isLive($page)) {
            return null;
        }
        $b = DB::table('landing_pages')->where('slug', $page->ab_slug)->whereNull('deleted_at')->first();

        return $b && self::isLive($b) ? (string) $b->slug : null;
    }

    private function stats(int $days): Response
    {
        $days = max(0, min(365, $days));
        $since = $days > 0 ? now('Asia/Dhaka')->subDays($days - 1)->startOfDay() : null;
        $out = [];
        foreach (DB::table('landing_pages')->whereNull('deleted_at')->get() as $p) {
            $views = $days > 0
                ? (int) DB::table('landing_page_views')->where('page_id', $p->id)->where('day', '>=', $since->toDateString())->sum('views')
                : (int) $p->views;
            $at = '%/lp/'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $p->slug);
            // the slug must end there: /lp/honey is not /lp/honey-offer
            $q = DB::table('orders')->where(fn ($w) => $w->where('landing_slug', $p->slug)->orWhere('meta_landing_url', 'like', $at)
                ->orWhere('meta_landing_url', 'like', $at.'?%')->orWhere('meta_landing_url', 'like', $at.'/%')->orWhere('meta_landing_url', 'like', $at.'#%'));
            if ($since) {
                $q->where('created_at', '>=', $since->copy()->utc()->format('Y-m-d H:i:s'));
            }
            $all = (clone $q)->whereNotIn('status', ['abandoned'])->count();
            $cancelled = (clone $q)->where('status', 'cancelled')->count();
            $delivered = (clone $q)->whereIn('status', ['delivered', 'partial_delivered'])->count();
            $revenue = (float) (clone $q)->whereNotIn('status', ['abandoned', 'cancelled'])->sum('total');
            $out[] = [
                'id' => $p->id, 'title' => $p->title, 'slug' => $p->slug, 'live' => self::isLive($p), 'views' => $views,
                'orders' => $all, 'cancelled' => $cancelled, 'delivered' => $delivered, 'revenue' => round($revenue, 2),
                'conversion' => $views > 0 ? round($all / $views * 100, 2) : null,
                'ab_slug' => $p->ab_slug ?? null, 'ab_share' => (int) ($p->ab_share ?? 50), 'ab_started_at' => $p->ab_started_at ?? null,
            ];
        }

        return $this->json(['days' => $days, 'pages' => $out]);
    }

    private const DEFAULT_SETTINGS = [
        'stickyBar' => ['enabled' => false, 'label' => ''],
        'floating' => ['whatsapp' => '', 'call' => '', 'message' => '', 'mobile' => true, 'desktop' => true],
        'keepCart' => false,
        'autoEvents' => true,
        'defaultOg' => '',
        'defaultButton' => '',
    ];

    public function settings(): array
    {
        $row = DB::table('landing_settings')->where('key', 'general')->value('value');
        $saved = is_string($row) ? (json_decode($row, true) ?: []) : [];

        return array_replace_recursive(self::DEFAULT_SETTINGS, $saved);
    }

    /** What a visitor's page needs: no staff data. */
    private function publicSettings(): array
    {
        return $this->settings();
    }

    private function settingsSave(array $b): Response
    {
        $in = is_array($b['settings'] ?? null) ? $b['settings'] : [];
        $digits = fn ($v) => substr(preg_replace('/[^0-9+]/', '', (string) $v) ?? '', 0, 20);
        $clean = [
            'stickyBar' => ['enabled' => ! empty($in['stickyBar']['enabled']), 'label' => mb_substr(trim((string) ($in['stickyBar']['label'] ?? '')), 0, 40)],
            'floating' => [
                'whatsapp' => $digits($in['floating']['whatsapp'] ?? ''), 'call' => $digits($in['floating']['call'] ?? ''),
                'message' => mb_substr(trim((string) ($in['floating']['message'] ?? '')), 0, 200),
                'mobile' => ! empty($in['floating']['mobile']), 'desktop' => ! empty($in['floating']['desktop']),
            ],
            'keepCart' => ! empty($in['keepCart']),
            'autoEvents' => ! array_key_exists('autoEvents', $in) || ! empty($in['autoEvents']),
            'defaultOg' => mb_substr(trim((string) ($in['defaultOg'] ?? '')), 0, 500),
            'defaultButton' => mb_substr(trim((string) ($in['defaultButton'] ?? '')), 0, 40),
        ];
        DB::table('landing_settings')->updateOrInsert(['key' => 'general'], ['value' => json_encode($clean, JSON_UNESCAPED_UNICODE), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return $this->json(['settings' => $this->settings()]);
    }

    private function duplicate(string $id): Response
    {
        // The editor's address shows the page's slug (/admin/landing-pages/shoe-rack); old links with the id still work.
        $p = DB::table('landing_pages')->where(preg_match('/^[0-9a-f-]{36}$/i', $id) ? 'id' : 'slug', $id)->first();
        if (! $p) {
            return $this->json(['error' => 'Not found'], 404);
        }
        $new = (array) $p;
        $new['id'] = (string) Str::uuid();
        $new['slug'] = substr($p->slug, 0, 100).'-copy-'.Str::lower(Str::random(4));
        $new['title'] = $p->title.' (copy)';
        $new['status'] = 'draft';
        $new['publish_at'] = null;
        $new['deleted_at'] = null;
        $new['views'] = 0;
        $new['created_at'] = $new['updated_at'] = now('UTC')->format('Y-m-d H:i:s');
        DB::table('landing_pages')->insert($new);

        return $this->load($new['id']);
    }
}
