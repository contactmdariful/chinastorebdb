import { bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { SALE_STATUSES, REFUNDABLE_STATUSES } from '@/lib/orderLifecycle';
import { withProductCosts } from '@/lib/productCosts';


export interface DateRange {
  from: string; // ISO date
  to: string;
}

export function useSalesReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-sales', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .gte('created_at', bdDayStartIso(range.from))
        .lte('created_at', bdDayEndIso(range.to))
        .eq('is_deleted', false)
        .in('status', SALE_STATUSES)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}


export function useProfitLossReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-pnl', range],
    queryFn: async () => {
      const [ordersRes, incomesRes, expensesRes] = await Promise.all([
        supabase
          .from('orders')
          .select('total, shipping_cost, discount_amount, order_items(quantity, product_price, cost_price)')
          .gte('created_at', bdDayStartIso(range.from))
          .lte('created_at', bdDayEndIso(range.to))
          .eq('is_deleted', false)
          .in('status', SALE_STATUSES),
        supabase
          .from('incomes')
          .select('amount, description, income_date, income_categories(name_en)')
          .gte('income_date', range.from)
          .lte('income_date', range.to),
        supabase
          .from('expenses')
          .select('amount, description, expense_date, expense_categories(name_en)')
          .gte('expense_date', range.from)
          .lte('expense_date', range.to),
      ]);

      if (ordersRes.error) throw ordersRes.error;
      if (incomesRes.error) throw incomesRes.error;
      if (expensesRes.error) throw expensesRes.error;

      const orders = ordersRes.data ?? [];
      let productRevenue = 0;
      let shippingRevenue = 0;
      let discountTotal = 0;
      let costOfGoods = 0;

      orders.forEach((o: any) => {
        shippingRevenue += Number(o.shipping_cost || 0);
        discountTotal += Number(o.discount_amount || 0);
        (o.order_items || []).forEach((item: any) => {
          productRevenue += Number(item.product_price || 0) * Number(item.quantity || 1);
          costOfGoods += Number(item.cost_price || 0) * Number(item.quantity || 1);
        });
      });

      const revenue = productRevenue + shippingRevenue - discountTotal;
      const grossProfit = productRevenue - costOfGoods;
      const otherIncome = (incomesRes.data ?? []).reduce((s: number, i: any) => s + Number(i.amount || 0), 0);
      const totalExpenses = (expensesRes.data ?? []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
      const netProfit = grossProfit + otherIncome - totalExpenses;

      return {
        revenue,
        productRevenue,
        shippingRevenue,
        discountTotal,
        costOfGoods,
        grossProfit,
        otherIncome,
        totalExpenses,
        netProfit,
        incomes: incomesRes.data ?? [],
        expenses: expensesRes.data ?? [],
        orderCount: orders.length,
      };
    },
  });
}

export function useStockReport() {
  return useQuery({
    queryKey: ['report-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name_en, sku, price, is_active, product_variants(stock, size:sizes(name), color:colors(name))')
        .eq('is_active', true)
        .order('name_en');
      if (error) throw error;
      // Purchase cost is staff-only and comes from staff_product_costs().
      const withCosts = await withProductCosts((data ?? []) as Array<{ id: string }>);

      return withCosts.map((p: any) => {
        const variants = p.product_variants || [];
        const totalStock = variants.reduce((s: number, v: any) => s + Number(v.stock || 0), 0);
        const variantLabels = variants
          .filter((v: any) => v.stock > 0)
          .map((v: any) => {
            const parts = [v.size?.name, v.color?.name].filter(Boolean);
            return parts.length > 0 ? `${parts.join('/')}:${v.stock}` : `${v.stock}`;
          })
          .join(', ');
        return {
          id: p.id,
          name: p.name_en,
          sku: p.sku || '-',
          price: p.price,
          cost_price: p.cost_price || 0,
          totalStock,
          sizes: variantLabels || '-',
          lowStock: totalStock <= 5,
        };
      });
    },
  });
}

export function useCustomerReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-customers', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('id, name, phone, email, total_orders, successful_orders, cancelled_orders, risk_score, created_at')
        .eq('is_deleted', false)
        .gte('created_at', bdDayStartIso(range.from))
        .lte('created_at', bdDayEndIso(range.to))
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
}

export function useReturnsReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-returns', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, created_at, customer_name, customer_phone, total, status, notes, order_items(product_name, quantity, total)')
        .gte('created_at', bdDayStartIso(range.from))
        .lte('created_at', bdDayEndIso(range.to))
        .eq('is_deleted', false)
        .in('status', REFUNDABLE_STATUSES)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
}

export function useExpenseReport(range: DateRange) {
  return useQuery({
    queryKey: ['report-expenses', range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_categories(name_en)')
        .gte('expense_date', range.from)
        .lte('expense_date', range.to)
        .order('expense_date', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}
