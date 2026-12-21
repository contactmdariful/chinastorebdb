// Only orders the shop has actually accepted count as a Meta "Purchase".
// Pending, incomplete (abandoned), cancelled and returned orders never do.
export const PURCHASE_ELIGIBLE_STATUSES = ['confirmed', 'shipped', 'delivered'] as const;

export function isPurchaseEligible(status: string | null | undefined, isDeleted?: boolean | null): boolean {
  if (isDeleted) return false;
  return (PURCHASE_ELIGIBLE_STATUSES as readonly string[]).includes(String(status ?? ''));
}
