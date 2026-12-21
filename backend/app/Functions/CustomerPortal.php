<?php

namespace App\Functions;

use App\Support\Db\Rows;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Customer dashboard API (/functions/v1/customer-portal). The signed-in customer (customers.auth_user_id) only:
 * their orders with full details and invoice data, payments, return requests, saved products, address book and reviews.
 * Unlike track-order (phone lookup, masked), nothing here is masked, so every action requires the account.
 * Never returns cost, margin, staff notes, risk or courier credentials.
 */
final class CustomerPortal extends EdgeFunction
{
    /** Days after delivery a return can still be requested. */
    public const RETURN_DAYS = 7;

    public const RETURN_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'size_issue', 'changed_mind', 'other'];

    private const OPEN_RETURN = ['requested', 'approved', 'received'];

    public function handle(Request $request, string $subpath): Response
    {
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        $user = $request->user();
        if (! $user) {
            return $this->json(['error' => 'Unauthorized'], 401);
        }
        $c = DB::table('customers')->where('auth_user_id', $user->id)->where('is_deleted', 0)->orderBy('created_at')->first();
        if (! $c) {
            return $this->json(['error' => 'No customer account for this login'], 403);
        }
        try {
            $b = json_decode($request->getContent(), true, 512, JSON_THROW_ON_ERROR);
            $b = is_array($b) ? $b : [];

            return match ($b['action'] ?? null) {
                'overview' => $this->json($this->overview($c)),
                'orders' => $this->json(['orders' => $this->orders($c)]),
                'order' => $this->order($c, (string) ($b['order_id'] ?? '')),
                'payments' => $this->json($this->payments($c)),
                'returns' => $this->json($this->returns($c)),
                'request-return' => $this->requestReturn($c, $b),
                'cancel-return' => $this->cancelReturn($c, (string) ($b['id'] ?? '')),
                'wishlist' => $this->json(['items' => $this->wishlist($c)]),
                'wishlist-toggle' => $this->wishlistToggle($c, (string) ($b['product_id'] ?? '')),
                'addresses' => $this->json(['addresses' => $this->addresses($c)]),
                'address-save' => $this->addressSave($c, $b),
                'address-delete' => $this->addressDelete($c, (string) ($b['id'] ?? '')),
                'address-default' => $this->addressDefault($c, (string) ($b['id'] ?? '')),
                'reviews' => $this->json($this->reviews($c)),
                'review-save' => $this->reviewSave($c, $b),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\Throwable $e) {
            Log::error('CUSTOMER_PORTAL_E01', ['error' => $e->getMessage()]);

            return $this->json(['error' => 'Internal server error'], 500);
        }
    }

    // --- identity ------------------------------------------------------------------------------------

    /** 01XXXXXXXXX / +8801… / 8801… → 8801XXXXXXXXX (how orders store the phone). */
    public static function normPhone(?string $phone): string
    {
        $p = preg_replace('/\D/', '', (string) $phone) ?? '';
        if ($p === '') {
            return '';
        }
        if (! str_starts_with($p, '880')) {
            $p = str_starts_with($p, '0') ? '880'.substr($p, 1) : '880'.$p;
        }

        return $p;
    }

    /** @return list<string> the phone as orders, reviews and the account may have stored it */
    private function phoneForms(object $c): array
    {
        $n = self::normPhone($c->phone);

        return array_values(array_unique(array_filter([$n, $n !== '' ? '0'.substr($n, 3) : '', (string) $c->phone])));
    }

    private function ordersQuery(object $c)
    {
        $forms = $this->phoneForms($c);

        return DB::table('orders')->where('is_deleted', 0)
            ->where(fn ($q) => $q->where('customer_id', $c->id)->orWhereIn('customer_phone', $forms));
    }

    // --- orders --------------------------------------------------------------------------------------

    private const ORDER_FIELDS = ['id', 'order_number', 'status', 'payment_status', 'created_at', 'updated_at', 'confirmed_at', 'delivered_at', 'total', 'subtotal',
        'shipping_cost', 'shipping_zone', 'discount_amount', 'discount_note', 'customer_name', 'customer_phone', 'customer_address', 'notes', 'tracking_code',
        'consignment_id', 'advance_payment_status', 'advance_payment_amount', 'advance_payment_method', 'return_status', 'cod_collected'];

    /** @return list<array<string,mixed>> */
    private function orders(object $c, ?string $onlyId = null, int $limit = 200): array
    {
        $q = $this->ordersQuery($c)->orderByDesc('created_at')->limit($limit);
        if ($onlyId !== null) {
            $q->where('id', $onlyId);
        }
        $orders = $q->get();
        if ($orders->isEmpty()) {
            return [];
        }
        $ids = $orders->pluck('id');
        $items = DB::table('order_items as oi')->leftJoin('products as p', 'p.id', '=', 'oi.product_id')->whereIn('oi.order_id', $ids)
            ->orderBy('oi.created_at')->orderBy('oi.id')
            ->get(['oi.id', 'oi.order_id', 'oi.product_id', 'oi.product_name', 'oi.product_price', 'oi.size', 'oi.color', 'oi.quantity', 'oi.total', 'p.slug']);
        $images = $this->firstImages($items->pluck('product_id')->filter()->unique()->values()->all());
        $events = DB::table('order_events')->whereIn('order_id', $ids)->where(fn ($e) => $e->where('event_type', 'created')
            ->orWhere(fn ($x) => $x->where('event_type', 'status_changed')->where('field', 'status')))
            ->orderBy('created_at')->get(['order_id', 'event_type', 'new_value', 'created_at']);
        $returns = DB::table('return_requests')->whereIn('order_id', $ids)->orderByDesc('created_at')->get();

        return $orders->map(function ($o) use ($items, $images, $events, $returns) {
            $row = array_intersect_key(Rows::json('orders', $o), array_flip(self::ORDER_FIELDS));
            $row['items'] = $items->where('order_id', $o->id)->map(function ($i) use ($images) {
                $r = Rows::json('order_items', $i);

                return ['id' => $i->id, 'product_id' => $i->product_id, 'slug' => $i->slug, 'product_name' => $i->product_name, 'product_price' => (float) $i->product_price,
                    'size' => $i->size, 'color' => $i->color, 'quantity' => (int) $i->quantity, 'total' => (float) $i->total, 'image_url' => $images[$i->product_id] ?? null];
            })->values()->all();
            $row['history'] = $events->where('order_id', $o->id)->map(fn ($e) => ['status' => $e->event_type === 'created' ? 'pending' : $e->new_value,
                'at' => Rows::json('order_events', $e)['created_at'] ?? null])->values()->all();
            $row['return_request'] = ($rr = $returns->firstWhere('order_id', $o->id)) ? $this->returnRow($rr) : null;
            $row['can_request_return'] = $this->canRequestReturn($o, $row['return_request']);

            return $row;
        })->values()->all();
    }

    private function order(object $c, string $id): Response
    {
        $list = $id === '' ? [] : $this->orders($c, $id);
        if ($list === []) {
            return $this->json(['error' => 'Order not found'], 404);
        }

        return $this->json(['order' => $list[0]]);
    }

    /** @param  list<string>  $productIds */
    private function firstImages(array $productIds): array
    {
        $map = [];
        if ($productIds !== []) {
            foreach (DB::table('product_images')->whereIn('product_id', $productIds)->orderBy('sort_order')->get(['product_id', 'image_url']) as $img) {
                $map[$img->product_id] ??= $img->image_url;
            }
        }

        return $map;
    }

    private function overview(object $c): array
    {
        $all = $this->ordersQuery($c)->get(['id', 'status', 'total']);
        $count = fn (array $st) => $all->whereIn('status', $st)->count();
        $bought = DB::table('order_items')->whereIn('order_id', $all->pluck('id'))->pluck('product_id')->all();
        $rec = DB::table('products')->where('is_active', 1)->whereNotIn('id', $bought ?: ['-'])
            ->orderByDesc('is_featured')->orderByDesc('created_at')->limit(4)->get(['id', 'name_en', 'slug', 'price', 'compare_price']);
        $images = $this->firstImages($rec->pluck('id')->all());

        return [
            'profile' => ['name' => $c->name, 'phone' => $c->phone, 'email' => $c->email],
            'stats' => [
                'total' => $all->count(),
                'in_progress' => $count(['pending', 'confirmed', 'shipped']),
                'delivered' => $count(['delivered', 'partial_delivered']),
                'wishlist' => DB::table('customer_wishlist_items')->where('customer_id', $c->id)->count(),
                'spent' => round((float) $all->whereIn('status', ['delivered', 'partial_delivered'])->sum('total'), 2),
            ],
            'recent' => $this->orders($c, null, 3),
            'recommended' => $rec->map(fn ($p) => ['id' => $p->id, 'name' => $p->name_en, 'slug' => $p->slug, 'price' => (float) $p->price,
                'compare_price' => $p->compare_price !== null ? (float) $p->compare_price : null, 'image_url' => $images[$p->id] ?? null])->all(),
        ];
    }

    // --- payments ------------------------------------------------------------------------------------

    /** What was paid and what is still due for each order (cash on delivery unless an advance was taken). */
    private function payments(object $c): array
    {
        $rows = [];
        $paidTotal = 0.0;
        $dueTotal = 0.0;
        foreach ($this->ordersQuery($c)->orderByDesc('created_at')->limit(200)->get() as $o) {
            $total = (float) $o->total;
            $advance = $o->advance_payment_status === 'paid' ? (float) ($o->advance_payment_amount ?? 0) : 0.0;
            $closed = in_array($o->status, ['cancelled', 'abandoned', 'returned'], true);
            if (in_array($o->status, ['delivered'], true) || $o->payment_status === 'paid') {
                $paid = $total;
            } elseif ($o->status === 'partial_delivered') {
                $paid = min($total, (float) ($o->cod_collected ?? 0) + $advance);
            } else {
                $paid = $advance;
            }
            $due = $closed ? 0.0 : max(0.0, $total - $paid);
            $status = $closed ? ($paid > 0 && $o->status !== 'cancelled' ? 'refund_review' : 'closed') : ($due <= 0.0 ? 'paid' : ($paid > 0 ? 'partial' : 'due'));
            $rows[] = ['order_id' => $o->id, 'order_number' => $o->order_number, 'date' => Rows::json('orders', $o)['created_at'],
                'method' => $o->advance_payment_method ?: 'cod', 'total' => $total, 'paid' => round($paid, 2), 'due' => round($due, 2), 'status' => $status,
                'order_status' => $o->status, 'transaction_id' => $o->payment_transaction_id ?? null];
            $paidTotal += $paid;
            $dueTotal += $due;
        }

        return ['payments' => $rows, 'paid_total' => round($paidTotal, 2), 'due_total' => round($dueTotal, 2)];
    }

    // --- returns & refunds ---------------------------------------------------------------------------

    private function returnRow(object $r): array
    {
        return ['id' => $r->id, 'order_id' => $r->order_id, 'reason' => $r->reason, 'details' => $r->details, 'status' => $r->status,
            'staff_note' => $r->staff_note, 'items' => is_string($r->items) ? json_decode($r->items, true) : $r->items,
            'created_at' => Rows::json('return_requests', $r)['created_at'], 'resolved_at' => $r->resolved_at ? Rows::json('return_requests', $r)['resolved_at'] : null];
    }

    private function canRequestReturn(object $o, ?array $existing): bool
    {
        if ($o->status !== 'delivered') {
            return false;
        }
        if ($existing && in_array($existing['status'], [...self::OPEN_RETURN, 'refunded'], true)) {
            return false;
        }
        $at = $o->delivered_at ?? $o->updated_at;

        return $at !== null && strtotime($at.' UTC') >= time() - self::RETURN_DAYS * 86400;
    }

    private function returns(object $c): array
    {
        $orders = $this->ordersQuery($c)->get(['id', 'order_number', 'status', 'total', 'created_at']);
        $requests = DB::table('return_requests')->whereIn('order_id', $orders->pluck('id'))->orderByDesc('created_at')->get();
        $byOrder = $orders->keyBy('id');
        $list = $requests->map(fn ($r) => $this->returnRow($r) + ['order_number' => $byOrder[$r->order_id]->order_number, 'order_total' => (float) $byOrder[$r->order_id]->total])->all();
        // Returned or partly delivered orders the courier brought back, even without a request from the customer.
        $courier = $orders->whereIn('status', ['returned', 'partial_delivered'])->map(fn ($o) => ['order_id' => $o->id, 'order_number' => $o->order_number,
            'status' => $o->status, 'total' => (float) $o->total])->values()->all();

        return ['requests' => $list, 'courier_returns' => $courier, 'return_days' => self::RETURN_DAYS, 'reasons' => self::RETURN_REASONS];
    }

    private function requestReturn(object $c, array $b): Response
    {
        $reason = (string) ($b['reason'] ?? '');
        if (! in_array($reason, self::RETURN_REASONS, true)) {
            return $this->json(['error' => 'Please choose a reason'], 400);
        }
        $details = mb_substr(trim((string) ($b['details'] ?? '')), 0, 1000);
        if ($reason === 'other' && mb_strlen($details) < 5) {
            return $this->json(['error' => 'Please describe the problem'], 400);
        }

        return DB::transaction(function () use ($c, $b, $reason, $details) {
            $o = $this->ordersQuery($c)->where('id', (string) ($b['order_id'] ?? ''))->lockForUpdate()->first();
            if (! $o) {
                return $this->json(['error' => 'Order not found'], 404);
            }
            $existing = DB::table('return_requests')->where('order_id', $o->id)->orderByDesc('created_at')->first();
            if (! $this->canRequestReturn($o, $existing ? $this->returnRow($existing) : null)) {
                return $this->json(['error' => 'A return can only be requested within '.self::RETURN_DAYS.' days of delivery, once per order'], 422);
            }
            $valid = DB::table('order_items')->where('order_id', $o->id)->pluck('quantity', 'id')->all();
            $items = [];
            foreach ((array) ($b['items'] ?? []) as $i) {
                $id = (string) ($i['order_item_id'] ?? '');
                $qty = (int) ($i['quantity'] ?? 0);
                if (isset($valid[$id]) && $qty >= 1) {
                    $items[] = ['order_item_id' => $id, 'quantity' => min($qty, (int) $valid[$id])];
                }
            }
            if ($items === []) {
                return $this->json(['error' => 'Choose at least one item to return'], 400);
            }
            $id = (string) Str::uuid();
            DB::table('return_requests')->insert(['id' => $id, 'order_id' => $o->id, 'customer_id' => $c->id, 'reason' => $reason,
                'details' => $details === '' ? null : $details, 'items' => json_encode($items), 'status' => 'requested']);
            DB::table('order_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'event_type' => 'return_requested', 'field' => null,
                'old_value' => null, 'new_value' => $reason, 'source' => 'customer', 'actor_id' => null,
                'details' => json_encode(['request_id' => $id, 'items' => $items, 'note' => $details], JSON_UNESCAPED_UNICODE)]);

            return $this->json(['success' => true, 'id' => $id]);
        });
    }

    private function cancelReturn(object $c, string $id): Response
    {
        $r = DB::table('return_requests')->where('id', $id)->where('customer_id', $c->id)->first();
        if (! $r || $r->status !== 'requested') {
            return $this->json(['error' => 'Only a request that is still waiting can be withdrawn'], 422);
        }
        DB::table('return_requests')->where('id', $id)->update(['status' => 'cancelled', 'resolved_at' => now('UTC')->format('Y-m-d H:i:s.u'), 'updated_at' => now('UTC')->format('Y-m-d H:i:s.u')]);

        return $this->json(['success' => true]);
    }

    // --- wishlist ------------------------------------------------------------------------------------

    private function wishlist(object $c): array
    {
        $rows = DB::table('customer_wishlist_items as w')->join('products as p', 'p.id', '=', 'w.product_id')->where('w.customer_id', $c->id)->where('p.is_active', 1)
            ->orderByDesc('w.created_at')->get(['p.id', 'p.name_en', 'p.slug', 'p.price', 'p.compare_price', 'w.created_at']);
        $images = $this->firstImages($rows->pluck('id')->all());
        $inStock = DB::table('product_variants')->whereIn('product_id', $rows->pluck('id'))->where('stock', '>', 0)->pluck('product_id')->flip();

        return $rows->map(fn ($p) => ['id' => $p->id, 'name' => $p->name_en, 'slug' => $p->slug, 'price' => (float) $p->price,
            'compare_price' => $p->compare_price !== null ? (float) $p->compare_price : null, 'image_url' => $images[$p->id] ?? null,
            'in_stock' => isset($inStock[$p->id])])->all();
    }

    private function wishlistToggle(object $c, string $productId): Response
    {
        if (! DB::table('products')->where('id', $productId)->where('is_active', 1)->exists()) {
            return $this->json(['error' => 'Product not found'], 404);
        }
        $q = DB::table('customer_wishlist_items')->where('customer_id', $c->id)->where('product_id', $productId);
        if ($q->exists()) {
            $q->delete();
            $saved = false;
        } else {
            DB::table('customer_wishlist_items')->insertOrIgnore(['id' => (string) Str::uuid(), 'customer_id' => $c->id, 'product_id' => $productId]);
            $saved = true;
        }

        return $this->json(['success' => true, 'saved' => $saved]);
    }

    // --- addresses -----------------------------------------------------------------------------------

    private function addresses(object $c): array
    {
        return DB::table('customer_addresses')->where('customer_id', $c->id)->orderByDesc('is_default')->orderBy('created_at')->get()
            ->map(fn ($a) => ['id' => $a->id, 'label' => $a->label, 'name' => $a->name, 'phone' => $a->phone, 'address' => $a->address,
                'city' => $a->city, 'area' => $a->area, 'is_default' => (bool) $a->is_default])->all();
    }

    private function addressSave(object $c, array $b): Response
    {
        $trim = fn ($k, $max) => mb_substr(trim((string) ($b[$k] ?? '')), 0, $max);
        $row = ['label' => $trim('label', 50) ?: 'Home', 'name' => $trim('name', 200), 'phone' => $trim('phone', 50), 'address' => $trim('address', 500),
            'city' => $trim('city', 100) ?: null, 'area' => $trim('area', 100) ?: null];
        if (mb_strlen($row['name']) < 2 || mb_strlen($row['address']) < 5) {
            return $this->json(['error' => 'Name and a full address are required'], 400);
        }
        if (! preg_match('/^(?:\+?880|0)?1[3-9]\d{8}$/', $row['phone'])) {
            return $this->json(['error' => 'Enter a valid Bangladesh mobile number'], 400);
        }

        return DB::transaction(function () use ($c, $b, $row) {
            $id = (string) ($b['id'] ?? '');
            $now = now('UTC')->format('Y-m-d H:i:s.u');
            if ($id !== '') {
                if (! DB::table('customer_addresses')->where('id', $id)->where('customer_id', $c->id)->exists()) {
                    return $this->json(['error' => 'Address not found'], 404);
                }
                DB::table('customer_addresses')->where('id', $id)->update($row + ['updated_at' => $now]);
            } else {
                if (DB::table('customer_addresses')->where('customer_id', $c->id)->count() >= 10) {
                    return $this->json(['error' => 'You can save up to 10 addresses'], 422);
                }
                $id = (string) Str::uuid();
                $first = ! DB::table('customer_addresses')->where('customer_id', $c->id)->exists();
                DB::table('customer_addresses')->insert($row + ['id' => $id, 'customer_id' => $c->id, 'is_default' => $first ? 1 : 0]);
            }
            if (! empty($b['is_default'])) {
                $this->makeDefault($c, $id);
            }

            return $this->json(['success' => true, 'id' => $id]);
        });
    }

    /** The default address is also the profile address, which checkout pre-fills. */
    private function makeDefault(object $c, string $id): void
    {
        DB::table('customer_addresses')->where('customer_id', $c->id)->update(['is_default' => 0]);
        DB::table('customer_addresses')->where('id', $id)->where('customer_id', $c->id)->update(['is_default' => 1]);
        $a = DB::table('customer_addresses')->where('id', $id)->first();
        if ($a) {
            DB::table('customers')->where('id', $c->id)->update(['address' => $a->address, 'city' => $a->city, 'area' => $a->area]);
        }
    }

    private function addressDefault(object $c, string $id): Response
    {
        if (! DB::table('customer_addresses')->where('id', $id)->where('customer_id', $c->id)->exists()) {
            return $this->json(['error' => 'Address not found'], 404);
        }
        DB::transaction(fn () => $this->makeDefault($c, $id));

        return $this->json(['success' => true]);
    }

    private function addressDelete(object $c, string $id): Response
    {
        $a = DB::table('customer_addresses')->where('id', $id)->where('customer_id', $c->id)->first();
        if (! $a) {
            return $this->json(['error' => 'Address not found'], 404);
        }
        DB::table('customer_addresses')->where('id', $id)->delete();
        if ($a->is_default && ($next = DB::table('customer_addresses')->where('customer_id', $c->id)->orderBy('created_at')->first())) {
            DB::transaction(fn () => $this->makeDefault($c, $next->id));
        }

        return $this->json(['success' => true]);
    }

    // --- reviews -------------------------------------------------------------------------------------

    private function reviews(object $c): array
    {
        $forms = $this->phoneForms($c);
        $mine = DB::table('product_reviews as r')->join('products as p', 'p.id', '=', 'r.product_id')->whereIn('r.customer_phone', $forms)
            ->orderByDesc('r.created_at')->get(['r.id', 'r.product_id', 'r.rating', 'r.comment', 'r.review_text', 'r.is_approved', 'r.created_at', 'p.name_en', 'p.slug']);
        $images = $this->firstImages($mine->pluck('product_id')->unique()->all());
        $reviewed = $mine->pluck('product_id')->flip();
        $toReview = DB::table('order_items as oi')->join('orders as o', 'o.id', '=', 'oi.order_id')->join('products as p', 'p.id', '=', 'oi.product_id')
            ->whereIn('o.id', $this->ordersQuery($c)->where('status', 'delivered')->pluck('id'))
            ->get(['oi.product_id', 'p.name_en', 'p.slug', 'o.order_number'])->unique('product_id')->filter(fn ($i) => ! isset($reviewed[$i->product_id]))->values();
        $images += $this->firstImages($toReview->pluck('product_id')->all());

        return [
            'reviews' => $mine->map(fn ($r) => ['id' => $r->id, 'product_id' => $r->product_id, 'product_name' => $r->name_en, 'slug' => $r->slug, 'rating' => (int) $r->rating,
                'comment' => $r->review_text ?: $r->comment, 'is_approved' => (bool) $r->is_approved, 'created_at' => Rows::json('product_reviews', $r)['created_at'] ?? null,
                'image_url' => $images[$r->product_id] ?? null])->all(),
            'to_review' => $toReview->map(fn ($i) => ['product_id' => $i->product_id, 'product_name' => $i->name_en, 'slug' => $i->slug, 'order_number' => $i->order_number,
                'image_url' => $images[$i->product_id] ?? null])->all(),
        ];
    }

    private function reviewSave(object $c, array $b): Response
    {
        $productId = (string) ($b['product_id'] ?? '');
        $rating = (int) ($b['rating'] ?? 0);
        $text = mb_substr(trim((string) ($b['comment'] ?? '')), 0, 2000);
        if ($rating < 1 || $rating > 5) {
            return $this->json(['error' => 'Choose 1 to 5 stars'], 400);
        }
        $bought = DB::table('order_items as oi')->whereIn('oi.order_id', $this->ordersQuery($c)->where('status', 'delivered')->pluck('id'))->where('oi.product_id', $productId)->exists();
        if (! $bought) {
            return $this->json(['error' => 'You can review products from your delivered orders'], 422);
        }
        $forms = $this->phoneForms($c);
        if (DB::table('product_reviews')->where('product_id', $productId)->whereIn('customer_phone', $forms)->exists()) {
            return $this->json(['error' => 'You already reviewed this product'], 422);
        }
        // New reviews wait for staff approval like every other review.
        DB::table('product_reviews')->insert(['id' => (string) Str::uuid(), 'product_id' => $productId, 'customer_name' => mb_substr($c->name, 0, 200),
            'customer_phone' => self::normPhone($c->phone), 'rating' => $rating, 'comment' => $text === '' ? null : $text, 'review_text' => $text === '' ? null : $text,
            'is_approved' => 0, 'is_verified' => 1]);

        return $this->json(['success' => true]);
    }
}
