import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import CreateOrderModal from './CreateOrderModal';

const mocks = vi.hoisted(() => ({ insertOrder: vi.fn(), success: vi.fn() }));

vi.mock('@/hooks/useSettings', () => ({
  useShippingRates: () => ({ data: { inside_dhaka: 60, outside_dhaka: 120 } }),
}));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: vi.fn() } }));
vi.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    // Purchase cost is staff-only and arrives through staff_product_costs().
    rpc: async (name: string) => name === 'staff_product_costs'
      ? { data: [{ product_id: 'product-1', cost_price: 50 }], error: null }
      : name === 'admin_reserve_order_stock' ? { data: { success: true }, error: null }
      : { data: null, error: new Error(`Unexpected rpc: ${name}`) },
    from: (table: string) => {
      if (table === 'products') return {
        select: () => ({ eq: () => ({ order: async () => ({ data: [{
          id: 'product-1', name_en: 'Shoe organizer', price: 100,
          cost_price: 50, sku: 'TEST', images: [],
          variants: [{ id: 'variant-1', stock: 5, size: { name: 'Standard' }, color: null }],
        }], error: null }) }) }),
      };
      if (table === 'customers') return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'customer-1' } }) }) }),
        update: () => ({ eq: async () => ({ error: null }) }),
      };
      if (table === 'orders') return {
        insert: (payload: unknown) => {
          mocks.insertOrder(payload);
          return { select: () => ({ single: async () => ({
            data: { id: 'order-144', order_number: '144' }, error: null,
          }) }) };
        },
      };
      if (table === 'order_items') return { insert: async () => ({ error: null }) };
      throw new Error(`Unexpected table: ${table}`);
    },
  },
}));

describe('manual order numbering', () => {
  it('lets the shared database generator assign 144 rather than a random ORD identifier', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onOpenChange = vi.fn();
    const view = render(<QueryClientProvider client={client}>
      <CreateOrderModal open onOpenChange={onOpenChange} />
    </QueryClientProvider>);

    fireEvent.change(screen.getByPlaceholderText('01XXXXXXXXX'), { target: { value: '01712345678' } });
    fireEvent.change(screen.getByPlaceholderText('Customer name'), { target: { value: 'Test buyer' } });
    fireEvent.change(screen.getByPlaceholderText('Full delivery address'), { target: { value: 'Test address, Dhaka' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Outside Dhaka' }));
    fireEvent.click(await screen.findByText('Shoe organizer'));
    fireEvent.click(screen.getByRole('button', { name: /Standard/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Messenger' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Order' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(mocks.insertOrder).toHaveBeenCalledTimes(1);
    expect(mocks.insertOrder.mock.calls[0][0]).toMatchObject({ src_channel: 'messenger',
      order_number: null, customer_id: 'customer-1', total: 220,
    });
    expect(mocks.success).toHaveBeenCalledWith('Order #144 created successfully');
    view.unmount();
    client.clear();
  });
});