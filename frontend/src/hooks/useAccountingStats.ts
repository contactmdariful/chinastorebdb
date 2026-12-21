import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { format, startOfMonth, endOfMonth, startOfDay, endOfDay , bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import { SALE_STATUSES } from '@/lib/salesLogic';


export interface AccountingStats {
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  otherIncome: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number;
  orderCount: number;
  expensesByCategory: { category: string; amount: number }[];
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export const useAccountingStats = (dateRange?: DateRange) => {
  const today = new Date();
  const defaultStartDate = format(startOfMonth(today), 'yyyy-MM-dd');
  const defaultEndDate = format(endOfMonth(today), 'yyyy-MM-dd');

  const startDate = dateRange?.startDate || defaultStartDate;
  const endDate = dateRange?.endDate || defaultEndDate;

  return useQuery({
    queryKey: ['accounting-stats', startDate, endDate],
    queryFn: async (): Promise<AccountingStats> => {
      // Fetch delivered orders with items and cost prices
      const { data: orders, error: ordersError } = await supabase
        .from('orders')
        .select(`
          id,
          total,
          shipping_cost,
          created_at,
          order_items(
            quantity,
            product_price,
            cost_price
          )
        `)
        .in('status', SALE_STATUSES)

        .eq('is_deleted', false)
        .gte('created_at', bdDayStartIso(startDate))
        .lte('created_at', bdDayEndIso(endDate));

      if (ordersError) throw ordersError;

      // Calculate revenue and cost from orders
      let totalRevenue = 0;
      let totalCost = 0;

      orders?.forEach((order) => {
        // Revenue = order total (includes shipping)
        totalRevenue += order.total || 0;
        
        // Cost = sum of (cost_price * quantity) for each item
        order.order_items?.forEach((item: any) => {
          totalCost += (item.cost_price || 0) * (item.quantity || 1);
        });
      });

      const grossProfit = totalRevenue - totalCost;

      // Fetch other income
      const { data: incomes, error: incomesError } = await supabase
        .from('incomes')
        .select('amount')
        .gte('income_date', startDate)
        .lte('income_date', endDate);

      if (incomesError) throw incomesError;

      const otherIncome = incomes?.reduce((sum, inc) => sum + (inc.amount || 0), 0) || 0;

      // Fetch expenses with categories
      const { data: expenses, error: expensesError } = await supabase
        .from('expenses')
        .select(`
          amount,
          category:expense_categories(name_en)
        `)
        .gte('expense_date', startDate)
        .lte('expense_date', endDate);

      if (expensesError) throw expensesError;

      const totalExpenses = expenses?.reduce((sum, exp) => sum + (exp.amount || 0), 0) || 0;

      // Group expenses by category
      const expenseMap = new Map<string, number>();
      expenses?.forEach((exp: any) => {
        const categoryName = exp.category?.name_en || 'Uncategorized';
        expenseMap.set(categoryName, (expenseMap.get(categoryName) || 0) + (exp.amount || 0));
      });

      const expensesByCategory = Array.from(expenseMap.entries()).map(([category, amount]) => ({
        category,
        amount,
      }));

      const netProfit = grossProfit + otherIncome - totalExpenses;
      const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

      return {
        totalRevenue,
        totalCost,
        grossProfit,
        otherIncome,
        totalExpenses,
        netProfit,
        profitMargin,
        orderCount: orders?.length || 0,
        expensesByCategory,
      };
    },
  });
};

// Hook for today's stats
export const useTodayStats = () => {
  const today = format(new Date(), 'yyyy-MM-dd');
  return useAccountingStats({ startDate: today, endDate: today });
};

// Hook for monthly trend data
export const useMonthlyProfitTrend = (months: number = 6) => {
  return useQuery({
    queryKey: ['monthly-profit-trend', months],
    queryFn: async () => {
      const trends: { month: string; revenue: number; cost: number; profit: number }[] = [];
      const today = new Date();

      for (let i = months - 1; i >= 0; i--) {
        const monthDate = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const monthStart = format(startOfMonth(monthDate), 'yyyy-MM-dd');
        const monthEnd = format(endOfMonth(monthDate), 'yyyy-MM-dd');
        const monthLabel = format(monthDate, 'MMM yyyy');

        // Fetch delivered orders for this month
        const { data: orders } = await supabase
          .from('orders')
          .select(`
            total,
            order_items(quantity, cost_price)
          `)
          .in('status', SALE_STATUSES)
          .eq('is_deleted', false)
          .gte('created_at', bdDayStartIso(monthStart))
          .lte('created_at', bdDayEndIso(monthEnd));

        let revenue = 0;
        let cost = 0;

        orders?.forEach((order) => {
          revenue += order.total || 0;
          order.order_items?.forEach((item: any) => {
            cost += (item.cost_price || 0) * (item.quantity || 1);
          });
        });

        trends.push({
          month: monthLabel,
          revenue,
          cost,
          profit: revenue - cost,
        });
      }

      return trends;
    },
  });
};
