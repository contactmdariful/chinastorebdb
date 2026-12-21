<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// The place read from the customer's one-line address (BdAddress) or set by staff on the order page:
// division / district / upazila-or-thana / postcode, for Meta matching (ct, st, zp) and courier booking.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('geo_division', 40)->nullable();
            $t->string('geo_district', 40)->nullable();
            $t->string('geo_upazila', 60)->nullable();
            $t->string('geo_postcode', 4)->nullable();
            $t->decimal('geo_confidence', 3, 2)->nullable();
            $t->string('geo_source', 10)->nullable(); // dict | admin
            $t->string('meta_client_ip', 64)->nullable(); // the buyer's IPv6 as their browser saw it (for Purchase)
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn(['geo_division', 'geo_district', 'geo_upazila', 'geo_postcode', 'geo_confidence', 'geo_source', 'meta_client_ip']));
    }
};
