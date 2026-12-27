<?php

namespace App\Functions;

use App\Support\Purchasing\Purchasing;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Suppliers, purchase orders and payments for the admin (/functions/v1/purchasing). Buying prices are staff-only
 * data, so everything here needs an admin or the accounting permission.
 *  - overview:      suppliers (with what is owed) and the latest purchase orders.
 *  - purchase:      one order with items and payments.
 *  - supplier_save, purchase_save, purchase_receive, purchase_cancel, payment_add.
 */
final class PurchasingAdmin extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        $user = $request->user();
        $acc = $user?->access();
        if (! $acc || ! ($acc->hasRole('super_admin', 'admin') || $acc->can('accounting.view'))) {
            return $this->json(['error' => 'Not allowed'], $user ? 403 : 401);
        }
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        $b = json_decode($request->getContent() ?: '{}', true);
        $b = is_array($b) ? $b : [];
        try {
            return match ((string) ($b['action'] ?? '')) {
                'overview' => $this->json(Purchasing::overview()),
                'purchase' => ($p = Purchasing::purchase((string) ($b['id'] ?? ''))) ? $this->json($p) : $this->json(['error' => 'Unknown purchase order'], 404),
                'supplier_save' => $this->json(Purchasing::saveSupplier($b)),
                'purchase_save' => $this->json(Purchasing::savePurchase($b, $user->id)),
                'purchase_receive' => $this->json(Purchasing::receive((string) ($b['id'] ?? ''), $user->id)),
                'purchase_cancel' => $this->cancel((string) ($b['id'] ?? '')),
                'payment_add' => $this->json(Purchasing::addPayment($b, $user->id)),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 422);
        }
    }

    private function cancel(string $id): Response
    {
        Purchasing::cancel($id);

        return $this->json(['ok' => true]);
    }
}
