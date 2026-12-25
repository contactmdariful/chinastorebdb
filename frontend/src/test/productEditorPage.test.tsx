import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { ProductWithDetails } from '@/types/database';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

// Any supabase chain resolves to an empty list.
const chain: Record<string, unknown> = new Proxy({}, {
  get: (_t, key) => key === 'then'
    ? (resolve: (v: unknown) => void) => resolve({ data: [], error: null })
    : () => chain,
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => chain, rpc: () => chain, storage: { from: () => chain } } }));
const stable = vi.hoisted(() => ({ list: { data: [] as unknown[] }, create: { mutateAsync: () => Promise.resolve() } }));
vi.mock('@/hooks/useBrands', () => ({ useActiveBrands: () => stable.list, useCreateBrand: () => stable.create }));
vi.mock('@/hooks/useColors', () => ({ useColors: () => stable.list }));
vi.mock('@/components/admin/VariantMatrix', () => ({ default: () => null }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/admin/MediaLibraryModal', () => ({ default: () => null }));
vi.mock('@/components/admin/description/ProductDescriptionEditor', () => ({ default: () => <div>editor</div> }));
vi.mock('@/components/admin/AdminLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const product = {
  id: '11111111-1111-1111-1111-111111111111', name_en: 'Shoe rack', slug: 'shoe-rack', description_en: '<p>x</p>',
  description_html: null, short_description: null, price: 3499, compare_price: 4999, cost_price: 2000, sku: null,
  video_url: null, is_active: true, is_featured: false, free_shipping: true, brand_id: null,
  created_at: '', updated_at: '', images: [{ id: 'i', product_id: 'p', image_url: 'https://x/a.webp', alt_text: null, sort_order: 0, created_at: '' }],
  variants: [{ id: 'v', product_id: 'p', size_id: null, color_id: null, stock: 7, sku_suffix: null, image_url: null, created_at: '' }],
  categories: [], specifications: [],
} as unknown as ProductWithDetails;

vi.mock('@/lib/adminProductDetail', async (orig) => ({
  ...(await orig<typeof import('@/lib/adminProductDetail')>()),
  adminProductDetailQuery: (id: string) => ({ queryKey: ['admin-product-detail', id], queryFn: async () => product }),
}));

import ProductEditor from '@/pages/admin/ProductEditor';

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/products/new" element={<ProductEditor />} />
          <Route path="/admin/products/:id/edit" element={<ProductEditor />} />
          <Route path="/admin/products" element={<p>list</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('product edit page', () => {
  it('loads the product on its own page with nothing unsaved', async () => {
    renderAt(`/admin/products/${product.id}/edit`);
    expect(await screen.findByText('All changes saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /View/ })).toBeNull(); // no public product page on this site
  });

  it('marks edits as unsaved and switches Active to draft', async () => {
    renderAt(`/admin/products/${product.id}/edit`);
    const name = await screen.findByLabelText('প্রোডাক্টের নাম *');
    fireEvent.change(name, { target: { value: 'Shoe rack 2' } });
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Active on website' }));
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeTruthy();
  });

  it('asks before leaving with unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderAt(`/admin/products/${product.id}/edit`);
    fireEvent.change(await screen.findByLabelText('প্রোডাক্টের নাম *'), { target: { value: 'changed' } });
    fireEvent.click(screen.getByRole('link', { name: /Products/ }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.queryByText('list')).toBeNull();
    confirm.mockRestore();
  });

  it('opens an empty form for a new product', async () => {
    renderAt('/admin/products/new');
    await waitFor(() => expect(screen.getByText('Not saved yet')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });
});
