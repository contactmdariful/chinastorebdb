import { sha256 } from './metaPayload.ts';
import { productionOrigin, productionUrl } from './metaPolicy.ts';
import { normalizeMatching, type MatchingContext } from './metaMatching.ts';
import { normalizeCustomer } from './metaCustomer.ts';
export async function draftMetaContext(req: Request, body: Record<string, unknown>) {
  const origin = req.headers.get('origin');
  if (!productionOrigin(origin)) return null;
  const b = body.meta_context as Record<string, unknown> | null;
  const source = productionUrl(b?.event_source_url) || `${origin}/checkout`;
  if (new URL(source).origin !== origin) return null;
  const fields = b?.matching_fields && typeof b.matching_fields === 'object' ? b.matching_fields as MatchingContext : {};
  const customer=normalizeCustomer({name:typeof body.name==='string'?body.name:undefined,phone:typeof body.phone==='string'?body.phone:undefined,address:typeof body.address==='string'?body.address:undefined,shippingZone:typeof body.shipping_zone==='string'?body.shipping_zone:undefined});
  const supported = normalizeMatching({ ...customer, em: fields.em, ct: customer.ct || fields.ct, st: customer.st || fields.st, zp: customer.zp || fields.zp, country:'bd' });
  return { event_source_url: source, client_user_agent: req.headers.get('user-agent')?.slice(0, 1000) || null,
    capability_hash: typeof b?.capability === 'string' && /^[a-f0-9]{64}$/.test(b.capability) ? await sha256(b.capability) : null,
    matching_fields: supported,
    ...normalizeMatching({external_id:typeof b?.external_id==='string'?b.external_id:undefined,fbp:typeof b?.fbp==='string'?b.fbp:undefined,fbc:typeof b?.fbc==='string'?b.fbc:undefined,fbclid:typeof b?.fbclid==='string'?b.fbclid:undefined,click_observed_at:typeof b?.click_observed_at==='number'?b.click_observed_at:undefined}) };
}