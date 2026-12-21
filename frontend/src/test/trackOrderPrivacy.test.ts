import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { maskAddress, maskName, publicOrderView } from '../../supabase/functions/_shared/publicOrderView';

const order = {
  id: 'o1', order_number: '185', status: 'shipped', created_at: 't0', updated_at: 't1', total: 1200, subtotal: 1100,
  shipping_cost: 100, shipping_zone: 'outside_dhaka', tracking_code: 'TRK1',
  customer_name: 'Rahim Uddin Ahmed', customer_phone: '8801712345678', customer_address: 'House 12, Road 5, Mirpur, Dhaka',
  ip_address: '192.0.2.10', device_id: 'dev', fbp: 'fb.1.x', fbc: 'fb.1.y', notes: 'private note', advance_payment_status: 'paid',
};
const item = { id: 'i1', order_id: 'o1', product_id: 'p1', product_name: 'Shirt', product_price: 550, size: 'M', color: null, quantity: 2, total: 1100, cost_price: 300 };

describe('public order view', () => {
  it('returns only what the tracking page shows, never contact, device, ad or cost data', () => {
    const view = publicOrderView(order, [item, { ...item, id: 'i2', order_id: 'other' }], { p1: 'img.webp' });
    expect(Object.keys(view).sort()).toEqual(['created_at', 'customer_address', 'customer_name', 'id', 'items', 'order_number',
      'shipping_cost', 'shipping_zone', 'status', 'subtotal', 'total', 'tracking_code', 'updated_at']);
    const text = JSON.stringify(view);
    for (const secret of ['8801712345678', '192.0.2.10', 'dev', 'fb.1.', 'private note', 'House 12', 'Uddin', '300']) expect(text).not.toContain(secret);
    expect((view.items as unknown[]).length).toBe(1);
    expect((view.items as Record<string, unknown>[])[0]).toMatchObject({ product_name: 'Shirt', quantity: 2, image_url: 'img.webp' });
  });
  it('masks names and addresses but keeps them recognisable', () => {
    expect(maskName('Rahim Uddin Ahmed')).toBe('Rahim U*** A***');
    expect(maskName('রহিম')).toBe('রহ***');
    expect(maskName(null)).toBe('');
    expect(maskAddress('House 12, Road 5, Mirpur, Dhaka')).toBe('***, Mirpur, Dhaka');
    expect(maskAddress('মিরপুর ১০ ঢাকা')).toMatch(/^.{1,8}\*\*\*$/u);
    expect(maskAddress('')).toBe('');
  });
});

describe('track-order entrypoint', () => {
  it('never returns raw order rows', async () => {
    const shared = readFileSync(resolve('supabase/functions/_shared/publicOrderView.ts'), 'utf8');
    const entry = readFileSync(resolve('supabase/functions/track-order/index.ts'), 'utf8');
    const strip = (src: string) => src.replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
    const table = (name: string) => {
      const data = name === 'orders' ? [order] : name === 'order_items' ? [item] : [{ product_id: 'p1', image_url: 'img.webp', sort_order: 0 }];
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'order']) chain[m] = () => chain;
      (chain as { then: unknown }).then = (resolve: (v: unknown) => void) => resolve({ data, error: null });
      return chain;
    };
    let handler: (r: Request) => Promise<Response> = async () => new Response();
    const context = createContext({ createClient: () => ({ from: table }), Request, Response, JSON, Object, String, Math, Set, console: { error() {} },
      Deno: { env: { get: () => 'synthetic' }, serve: (fn: typeof handler) => { handler = fn; } } });
    runInContext(ts.transpileModule(strip(shared) + '\n' + strip(entry), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, context);
    const res = await handler(new Request('https://x.invalid', { method: 'POST', body: JSON.stringify({ order_number: '185' }) }));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain('"order_number":"185"');
    for (const secret of ['8801712345678', '192.0.2.10', 'private note', 'House 12']) expect(text).not.toContain(secret);
  });
});
