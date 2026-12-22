<?php

use App\Support\Orders\OrderStock;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Orders already in Trash stop reserving stock (from now on, moving to Trash does this itself). */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('orders')->where('is_deleted', 1)->whereIn('status', ['pending', 'confirmed'])->whereNull('consignment_id')
            ->whereNull('stock_out_at')->whereNull('stock_released_at')->pluck('id') as $id) {
            DB::transaction(function () use ($id) {
                OrderStock::release((string) $id);
                DB::table('orders')->where('id', $id)->update(['stock_released_at' => now('UTC')->format('Y-m-d H:i:s.u')]);
            });
        }
    }

    public function down(): void {}
};
