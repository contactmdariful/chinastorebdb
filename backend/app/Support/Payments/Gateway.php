<?php

namespace App\Support\Payments;

/**
 * One online payment provider. Credentials come from Settings → Payment Gateways (site_settings.payment_gateways).
 * The browser's return trip is never trusted: every outcome is checked again with the provider's own API.
 */
interface Gateway
{
    public const ID = '';

    public function label(): string;

    /** True when every credential this provider needs is filled in. */
    public function configured(): bool;

    /**
     * Start a payment. $p: payment_id, amount (BDT, float), customer {name, phone, email, address}, order_number,
     * success_url, fail_url, cancel_url, ipn_url.
     *
     * @return array{url: string, transaction_id: string, raw: array}  throws GatewayError on failure
     */
    public function create(array $p): array;

    /**
     * Ask the provider what happened to a payment of ours.
     *
     * @param  string  $transactionId  the id we stored at create()
     * @param  array  $hint  values the browser/IPN brought back (only used to look the payment up, never believed)
     * @return array{paid: bool, failed: bool, amount: ?float, reference: ?string, raw: array}
     */
    public function verify(string $transactionId, array $hint = []): array;

    /** A cheap call that proves the saved credentials work. @return array{ok: bool, message: string} */
    public function test(): array;
}
