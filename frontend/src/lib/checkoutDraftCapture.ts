import { isValidCheckoutPhone, normalizeCheckoutPhone, resolveShippingZone } from './checkoutValidation';
import { unitPrice } from '@/lib/quantityTiers';
import type { CartItem } from '@/contexts/CartContext';

export const DRAFT_DEBOUNCE_MS = 1500;
export interface DraftSnapshot {
  phone: string; name: string; address: string;
  shippingZone: 'inside_dhaka' | 'outside_dhaka' | null;
  items: CartItem[];
}
/** Ad-click identifiers only (consent-gated by the caller, no contact fields). */
export type DraftMetaContext = Record<string, unknown> | null | undefined;
export function draftPayload(snapshot: DraftSnapshot, draftId: string, deviceId: string, metaContext?: DraftMetaContext) {
  if (!isValidCheckoutPhone(snapshot.phone) || !snapshot.items.length) return null;
  return { action: 'capture', draft_id: draftId, device_id: deviceId,
    ...(metaContext ? { meta_context: metaContext } : {}),
    phone: normalizeCheckoutPhone(snapshot.phone), name: snapshot.name || '', address: snapshot.address || '',
    shipping_zone: resolveShippingZone(snapshot.shippingZone),
    cart_data: snapshot.items.map(item => ({ productId: item.productId, productName: item.productName,
      price: unitPrice(item.price, item.tiers, item.quantity), quantity: item.quantity, size: item.size, color: item.color || null })) };
}

type Payload = NonNullable<ReturnType<typeof draftPayload>>;
type Result = { data: { success?: boolean; saved?: boolean; skipped?: boolean } | null; error: unknown };
export class DraftCaptureQueue {
  private savedHash: string | null = null;
  private pending: { body: Payload; keepalive: boolean } | null = null;
  private running: Promise<void> | null = null;
  private completed = false;
  constructor(private send: (body: Record<string, unknown>, keepalive: boolean) => Promise<Result>) {}

  save(body: Payload, keepalive = false): Promise<void> {
    if (this.completed || JSON.stringify(body) === this.savedHash) return this.running ?? Promise.resolve();
    this.pending = { body, keepalive };
    if (this.running) return this.running;
    this.running = this.drain().finally(() => { this.running = null; });
    return this.running;
  }
  private async drain() {
    while (this.pending) {
      const next = this.pending;
      this.pending = null;
      if (JSON.stringify(next.body) === this.savedHash) continue;
      try {
        const result = await this.send(next.body, next.keepalive);
        // invoke resolves on HTTP errors; never deduplicate a failed/skipped request.
        if (!result.error && result.data?.success && result.data.saved) this.savedHash = JSON.stringify(next.body);
      } catch { /* A later edit, close or bounded retry can try again. */ }
    }
  }
  async convert(draftId: string, deviceId: string, orderId: string) {
    this.completed = true;
    this.pending = null;
    await this.running;
    try {
      await this.send({ action: 'convert', draft_id: draftId, device_id: deviceId, order_id: orderId }, true);
    } catch { /* Never hold up the saved order. */ }
  }
}