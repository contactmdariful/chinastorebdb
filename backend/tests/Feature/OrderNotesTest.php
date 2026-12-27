<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** order-notes: the note log, pinned notes, assignment and the first-contact stamp that stops the call timer. */
class OrderNotesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
    }

    private function user(string $role): array
    {
        $id = (string) Str::uuid();
        $email = $role.'-'.Str::random(6).'@zabely.com';
        DB::table('users')->insert(['id' => $id, 'email' => $email, 'password' => bcrypt('Secret123')]);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'role' => $role]);
        DB::table('team_profiles')->insert(['id' => (string) Str::uuid(), 'user_id' => $id, 'full_name' => ucfirst($role).' '.Str::random(4), 'display_name' => null, 'is_active' => 1]);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/auth/v1/token?grant_type=password', ['email' => $email, 'password' => 'Secret123'])->json('access_token');

        return ['id' => $id, 'h' => ['Authorization' => 'Bearer '.$token]];
    }

    private function order(string $status = 'pending'): string
    {
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'R', 'phone' => '01712345678']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'customer_id' => $cust, 'order_number' => (string) random_int(10000, 99999), 'status' => $status, 'customer_name' => 'R',
            'customer_phone' => '8801712345678', 'customer_address' => 'Dhaka', 'subtotal' => 100, 'shipping_cost' => 0, 'total' => 100]);

        return $id;
    }

    private function fn(array $body, array $h)
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/order-notes', $body, $h);
    }

    public function test_notes_are_logged_with_author_and_the_first_one_stops_the_call_timer(): void
    {
        $a = $this->user('staff');
        $o = $this->order();
        $this->assertNull(DB::table('orders')->where('id', $o)->value('first_contact_at'));
        $r = $this->fn(['action' => 'add', 'order_id' => $o, 'kind' => 'call', 'body' => ' Did not pick up '], $a['h'])->assertOk();
        $r->assertJsonPath('note.body', 'Did not pick up')->assertJsonPath('note.kind', 'call');
        $this->assertNotNull(DB::table('orders')->where('id', $o)->value('first_contact_at'));
        $this->fn(['action' => 'add', 'order_id' => $o, 'kind' => 'bogus', 'body' => 'Second'], $a['h'])->assertOk()->assertJsonPath('note.kind', 'internal');
        $list = $this->fn(['action' => 'list', 'order_id' => $o], $a['h'])->assertOk()->json('notes');
        $this->assertSame(['Second', 'Did not pick up'], array_column($list, 'body'));
        $this->assertSame(2, DB::table('order_events')->where('order_id', $o)->where('event_type', 'note_added')->count());
    }

    public function test_empty_or_too_long_notes_and_unknown_orders_are_refused(): void
    {
        $a = $this->user('staff');
        $o = $this->order();
        $this->fn(['action' => 'add', 'order_id' => $o, 'body' => '   '], $a['h'])->assertStatus(422);
        $this->fn(['action' => 'add', 'order_id' => $o, 'body' => str_repeat('x', 1001)], $a['h'])->assertStatus(422);
        $this->fn(['action' => 'add', 'order_id' => (string) Str::uuid(), 'body' => 'hi'], $a['h'])->assertStatus(404);
        $this->postJson('/functions/v1/order-notes', ['action' => 'list', 'order_id' => $o])->assertStatus(401);
    }

    public function test_pinned_notes_are_listed_only_for_open_orders(): void
    {
        $a = $this->user('staff');
        $open = $this->order();
        $done = $this->order('delivered');
        $n1 = $this->fn(['action' => 'add', 'order_id' => $open, 'body' => 'Call after 6pm', 'pinned' => true], $a['h'])->json('note.id');
        $this->fn(['action' => 'add', 'order_id' => $done, 'body' => 'Old', 'pinned' => true], $a['h']);
        $this->fn(['action' => 'add', 'order_id' => $open, 'body' => 'Plain'], $a['h']);
        $pinned = $this->fn(['action' => 'pinned'], $a['h'])->assertOk()->json('pinned');
        $this->assertSame([$open], array_column($pinned, 'order_id'));
        $this->fn(['action' => 'pin', 'id' => $n1, 'pinned' => false], $a['h'])->assertOk();
        $this->assertSame([], $this->fn(['action' => 'pinned'], $a['h'])->json('pinned'));
    }

    public function test_staff_take_orders_for_themselves_and_only_managers_assign_others(): void
    {
        $staff = $this->user('staff');
        $other = $this->user('staff');
        $boss = $this->user('manager');
        $o = $this->order();
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => $other['id']], $staff['h'])->assertStatus(403);
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => $staff['id']], $staff['h'])->assertOk()->assertJsonPath('assigned', 1);
        $this->assertSame($staff['id'], DB::table('orders')->where('id', $o)->value('assigned_to'));
        $this->assertNotEmpty(DB::table('orders')->where('id', $o)->value('assigned_name'));
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => null], $other['h'])->assertOk()->assertJsonPath('assigned', 0); // not theirs
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => $other['id']], $other['h'])->assertOk()->assertJsonPath('assigned', 0); // already someone else's: cannot be taken over
        $this->assertSame($staff['id'], DB::table('orders')->where('id', $o)->value('assigned_to'));
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => $other['id']], $boss['h'])->assertOk();
        $this->assertSame($other['id'], DB::table('orders')->where('id', $o)->value('assigned_to'));
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => null], $other['h'])->assertOk()->assertJsonPath('assigned', 1);
        $this->assertNull(DB::table('orders')->where('id', $o)->value('assigned_to'));
        $this->fn(['action' => 'assign', 'order_ids' => [$o], 'user_id' => (string) Str::uuid()], $boss['h'])->assertStatus(422);
        $this->assertGreaterThanOrEqual(3, DB::table('order_events')->where('order_id', $o)->where('event_type', 'assigned')->count());
    }

    public function test_round_robin_shares_unassigned_orders_among_the_chosen_staff(): void
    {
        $a = $this->user('staff');
        $b = $this->user('staff');
        $boss = $this->user('manager');
        $taken = $this->order();
        DB::table('orders')->where('id', $taken)->update(['assigned_to' => $a['id'], 'assigned_name' => 'Keep']);
        $ids = [$this->order(), $this->order(), $this->order(), $this->order()];
        $this->fn(['action' => 'assign', 'mode' => 'round_robin', 'order_ids' => $ids, 'user_ids' => [$a['id'], $b['id']]], $a['h'])->assertStatus(403);
        $this->fn(['action' => 'assign', 'mode' => 'round_robin', 'order_ids' => array_merge([$taken], $ids), 'user_ids' => [$a['id'], $b['id']]], $boss['h'])->assertOk()->assertJsonPath('assigned', 4);
        $this->assertSame(2, DB::table('orders')->whereIn('id', $ids)->where('assigned_to', $a['id'])->count());
        $this->assertSame(2, DB::table('orders')->whereIn('id', $ids)->where('assigned_to', $b['id'])->count());
        $this->assertSame('Keep', DB::table('orders')->where('id', $taken)->value('assigned_name')); // already assigned: untouched
    }

    public function test_leaving_pending_or_recording_a_call_stops_the_timer_too(): void
    {
        $o = $this->order();
        DB::table('orders')->where('id', $o)->update(['first_contact_at' => null]);
        $h = $this->user('manager')['h'];
        $this->app['auth']->forgetGuards();
        $this->patchJson('/rest/v1/orders?id=eq.'.$o, ['status' => 'confirmed'], $h)->assertSuccessful();
        $this->assertNotNull(DB::table('orders')->where('id', $o)->value('first_contact_at'));
    }

    public function test_team_lists_staff_names_without_emails(): void
    {
        $a = $this->user('staff');
        $this->user('manager');
        $team = $this->fn(['action' => 'team'], $a['h'])->assertOk()->json('team');
        $this->assertCount(2, $team);
        $this->assertSame(['name', 'role', 'user_id'], collect($team[0])->keys()->sort()->values()->all());
    }
}
