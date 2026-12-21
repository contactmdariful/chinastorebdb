<?php

namespace Tests\Feature;

use App\Support\Rest\TableMeta;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** payment-gateway: SSLCOMMERZ, PayStation, EPS, UddoktaPay. The provider's own API decides what is paid. */
class PaymentGatewayTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        TableMeta::flush();
        DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        $this->settings([
            'sslcommerz' => ['enabled' => true, 'sandbox' => true, 'store_id' => 'testbox', 'store_password' => 'qwerty'],
            'paystation' => ['enabled' => true, 'sandbox' => true, 'merchant_id' => 'M1', 'password' => 'P1'],
            'eps' => ['enabled' => true, 'sandbox' => true, 'merchant_id' => 'm', 'store_id' => 's', 'username' => 'u', 'password' => 'p', 'hash_key' => 'hk'],
            'uddoktapay' => ['enabled' => false, 'api_key' => 'K'],
        ]);
    }

    private function settings(array $providers): void
    {
        DB::table('site_settings')->upsert([['id' => (string) Str::uuid(), 'key' => 'payment_gateways', 'value' => json_encode(['providers' => $providers])]], ['key'], ['value']);
    }

    private function order(array $over = []): string
    {
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'Rahim', 'phone' => '8801712345678']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(array_merge(['id' => $id, 'order_number' => (string) random_int(1000, 9999999), 'customer_id' => $customer, 'customer_name' => 'Rahim', 'customer_phone' => '8801712345678',
            'customer_address' => 'Mirpur 10, Dhaka', 'shipping_zone' => 'inside_dhaka', 'status' => 'pending', 'subtotal' => 1000, 'total' => 1060], $over));

        return $id;
    }

    private function fn(array $body, array $headers = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson('/functions/v1/payment-gateway', $body, $headers);
    }

    public function test_providers_lists_only_enabled_and_complete_ones_without_secrets(): void
    {
        $this->settings([
            'sslcommerz' => ['enabled' => true, 'store_id' => 'testbox', 'store_password' => 'qwerty', 'logo_url' => 'https://x.test/l.png'],
            'paystation' => ['enabled' => true, 'merchant_id' => 'M1'], // password missing
            'eps' => ['enabled' => false, 'merchant_id' => 'm', 'store_id' => 's', 'username' => 'u', 'password' => 'p', 'hash_key' => 'hk'],
        ]);
        $r = $this->fn(['action' => 'providers'])->assertOk();
        $this->assertSame([['id' => 'sslcommerz', 'label' => 'SSLCOMMERZ', 'logo_url' => 'https://x.test/l.png']], $r->json('providers'));
        $this->assertStringNotContainsString('qwerty', $r->getContent());
    }

    public function test_sslcommerz_create_then_return_verifies_with_the_validation_api(): void
    {
        $order = $this->order();
        Http::fake([
            'sandbox.sslcommerz.com/gwprocess/*' => Http::response(['status' => 'SUCCESS', 'sessionkey' => 'SK', 'GatewayPageURL' => 'https://sandbox.sslcommerz.com/EasyCheckOut/abc']),
            'sandbox.sslcommerz.com/validator/api/validationserverAPI.php*' => fn ($req) => Http::response(['status' => 'VALID', 'tran_id' => DB::table('payments')->value('transaction_id'), 'amount' => '1060.00', 'bank_tran_id' => 'BANK1']),
        ]);
        $r = $this->fn(['action' => 'create', 'provider' => 'sslcommerz', 'order_id' => $order])->assertOk()->assertJsonPath('success', true);
        $this->assertSame('https://sandbox.sslcommerz.com/EasyCheckOut/abc', $r->json('payment_url'));
        $pay = DB::table('payments')->first();
        $this->assertSame(['sslcommerz', 'pending', '1060.00'], [$pay->method, $pay->status, $pay->amount]);
        $sent = Http::recorded()->first()[0]->data();
        $this->assertSame(['testbox', '1060.00', 'BDT'], [$sent['store_id'], $sent['total_amount'], $sent['currency']]);

        // The gateway sends the customer back with a form POST; a made-up val_id gets us nowhere, the API answer decides.
        $this->app['auth']->forgetGuards();
        $this->post("/functions/v1/payment-gateway/return/sslcommerz/{$pay->id}/success", ['status' => 'VALID', 'val_id' => 'V1'])
            ->assertRedirect(config('app.url')."/payment-success?order_id=$order&provider=sslcommerz");
        $this->assertSame('completed', DB::table('payments')->value('status'));
        $o = DB::table('orders')->where('id', $order)->first();
        $this->assertSame(['paid', 'BANK1', 'sslcommerz', 'pending'], [$o->payment_status, $o->payment_transaction_id, $o->advance_payment_method, $o->status]);
    }

    public function test_a_forged_success_redirect_does_not_mark_anything_paid(): void
    {
        $order = $this->order();
        Http::fake([
            'sandbox.sslcommerz.com/gwprocess/*' => Http::response(['status' => 'SUCCESS', 'GatewayPageURL' => 'https://sandbox.sslcommerz.com/x']),
            'sandbox.sslcommerz.com/validator/*' => Http::response(['status' => 'INVALID_TRANSACTION', 'no_of_trans_found' => 0, 'element' => []]),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'sslcommerz', 'order_id' => $order])->assertOk();
        $pay = DB::table('payments')->first();
        $this->post("/functions/v1/payment-gateway/return/sslcommerz/{$pay->id}/success", ['status' => 'VALID', 'val_id' => 'FAKE'])->assertRedirect();
        $this->assertSame('pending', DB::table('payments')->value('status'));
        $this->assertSame('pending', DB::table('orders')->where('id', $order)->value('payment_status'));
    }

    public function test_underpaid_amount_is_not_accepted(): void
    {
        $order = $this->order();
        Http::fake([
            'sandbox.paystation.com.bd/initiate-payment' => Http::response(['status_code' => '200', 'status' => 'success', 'payment_url' => 'https://sandbox.paystation.com.bd/pay/1']),
            'sandbox.paystation.com.bd/transaction-status' => Http::response(['status_code' => '200', 'data' => ['trx_status' => 'Success', 'payment_amount' => 100, 'trx_id' => 'T']]),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'paystation', 'order_id' => $order])->assertOk();
        $pay = DB::table('payments')->first();
        $this->get("/functions/v1/payment-gateway/return/paystation/{$pay->id}/success")->assertRedirect();
        $this->assertSame('mismatch', DB::table('payments')->value('status'));
        $this->assertSame('pending', DB::table('orders')->where('id', $order)->value('payment_status'));
    }

    public function test_paystation_create_sends_whole_taka_and_ipn_marks_paid_once(): void
    {
        $order = $this->order(['total' => 1060.5]);
        Http::fake([
            'sandbox.paystation.com.bd/initiate-payment' => Http::response(['status_code' => '200', 'status' => 'success', 'payment_url' => 'https://sandbox.paystation.com.bd/pay/1']),
            'sandbox.paystation.com.bd/transaction-status' => Http::response(['status_code' => '200', 'data' => ['trx_status' => 'success', 'payment_amount' => 1061, 'trx_id' => 'TRX9']]),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'paystation', 'order_id' => $order])->assertOk()->assertJsonPath('success', true);
        $init = Http::recorded()->first()[0];
        $this->assertSame('M1', $init->data()['merchantId']);
        $this->assertSame(1061, (int) $init->data()['payment_amount']);
        $invoice = DB::table('payments')->value('transaction_id');

        $this->fn(['invoice_number' => $invoice, 'trx_status' => 'Success', 'trx_amount' => 1]);  // not an IPN route yet: ignored
        $this->assertSame('pending', DB::table('payments')->value('status'));
        $this->app['auth']->forgetGuards();
        $this->postJson('/functions/v1/payment-gateway/ipn/paystation', ['invoice_number' => $invoice, 'trx_status' => 'Success', 'trx_amount' => 1])->assertOk();
        $this->postJson('/functions/v1/payment-gateway/ipn/paystation', ['invoice_number' => $invoice])->assertOk(); // retried
        $this->assertSame('completed', DB::table('payments')->value('status'));
        $this->assertSame('TRX9', DB::table('orders')->where('id', $order)->value('payment_transaction_id'));
        $this->assertSame(1, DB::table('payments')->count());
    }

    public function test_eps_signs_requests_and_verifies_by_merchant_transaction_id(): void
    {
        $order = $this->order();
        Http::fake([
            'sandboxpgapi.eps.com.bd/v1/Auth/GetToken' => Http::response(['token' => 'TKN']),
            'sandboxpgapi.eps.com.bd/v1/EPSEngine/InitializeEPS' => Http::response(['TransactionId' => 'E1', 'RedirectURL' => 'https://pg.eps.com.bd/PG?data=1']),
            'sandboxpgapi.eps.com.bd/v1/EPSEngine/CheckMerchantTransactionStatus*' => Http::response(['Status' => 'Success', 'TotalAmount' => 1060, 'EPSTransactionId' => 'E1']),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'eps', 'order_id' => $order])->assertOk()->assertJsonPath('payment_url', 'https://pg.eps.com.bd/PG?data=1');
        $recorded = Http::recorded();
        $this->assertSame(base64_encode(hash_hmac('sha512', 'u', 'hk', true)), $recorded[0][0]->header('x-hash')[0]);
        $tran = DB::table('payments')->value('transaction_id');
        $this->assertGreaterThanOrEqual(10, strlen($tran));
        $this->assertSame(base64_encode(hash_hmac('sha512', $tran, 'hk', true)), $recorded[1][0]->header('x-hash')[0]);
        $this->assertSame('Bearer TKN', $recorded[1][0]->header('Authorization')[0]);

        $id = DB::table('payments')->value('id');
        $this->get("/functions/v1/payment-gateway/return/eps/$id/success")->assertRedirect(config('app.url')."/payment-success?order_id=$order&provider=eps");
        $this->assertSame('paid', DB::table('orders')->where('id', $order)->value('payment_status'));
    }

    public function test_a_cancelled_or_paid_order_cannot_start_a_payment_and_failure_hides_the_reason(): void
    {
        Http::fake(['sandbox.sslcommerz.com/*' => Http::response(['status' => 'FAILED', 'failedreason' => 'Invalid Information secret'])]);
        $this->fn(['action' => 'create', 'provider' => 'sslcommerz', 'order_id' => $this->order(['status' => 'cancelled'])])->assertStatus(400);
        $this->fn(['action' => 'create', 'provider' => 'sslcommerz', 'order_id' => $this->order(['payment_status' => 'paid'])])->assertStatus(400);
        $this->fn(['action' => 'create', 'provider' => 'uddoktapay', 'order_id' => $this->order()])->assertStatus(400); // switched off
        $r = $this->fn(['action' => 'create', 'provider' => 'sslcommerz', 'order_id' => $this->order()])->assertStatus(400);
        $this->assertStringNotContainsString('secret', $r->getContent());
        $this->assertSame('failed', DB::table('payments')->value('status'));
    }

    public function test_uddoktapay_driver_and_status_action(): void
    {
        $this->settings(['uddoktapay' => ['enabled' => true, 'sandbox' => true, 'api_key' => 'K']]);
        $order = $this->order(['order_number' => '501']);
        Http::fake([
            'sandbox.uddoktapay.com/api/checkout-v2' => Http::response(['status' => true, 'payment_url' => 'https://sandbox.uddoktapay.com/payment/INV1', 'invoice_id' => 'INV1']),
            'sandbox.uddoktapay.com/api/verify-payment' => Http::response(['status' => 'COMPLETED', 'amount' => '1060.00', 'transaction_id' => 'U1']),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'uddoktapay', 'order_id' => $order])->assertOk()->assertJsonPath('success', true);
        $this->assertSame('INV1', DB::table('payments')->value('transaction_id'));
        // The success page asks "is it paid?": the provider is asked again, the answer is stored.
        $this->fn(['action' => 'status', 'order_id' => $order])->assertOk()->assertJson(['paid' => true, 'order_number' => '501', 'provider' => 'uddoktapay']);
        $this->assertSame('paid', DB::table('orders')->where('id', $order)->value('payment_status'));
    }

    public function test_advance_orders_are_confirmed_when_paid_and_test_needs_staff(): void
    {
        $order = $this->order(['requires_advance_payment' => 1, 'advance_payment_amount' => 60, 'advance_payment_status' => 'pending']);
        Http::fake([
            'sandbox.paystation.com.bd/initiate-payment' => Http::response(['status' => 'success', 'payment_url' => 'https://sandbox.paystation.com.bd/pay/2']),
            'sandbox.paystation.com.bd/transaction-status' => Http::response(['data' => ['trx_status' => 'Success', 'payment_amount' => 60, 'trx_id' => 'A1']]),
        ]);
        $this->fn(['action' => 'create', 'provider' => 'paystation', 'order_id' => $order])->assertOk();
        $this->assertSame('60.00', DB::table('payments')->value('amount')); // the advance, not the whole order
        $this->get('/functions/v1/payment-gateway/return/paystation/'.DB::table('payments')->value('id').'/success')->assertRedirect();
        $o = DB::table('orders')->where('id', $order)->first();
        $this->assertSame(['paid', 'confirmed'], [$o->advance_payment_status, $o->status]);
        $this->fn(['action' => 'test', 'provider' => 'eps'])->assertStatus(401);
    }
}
