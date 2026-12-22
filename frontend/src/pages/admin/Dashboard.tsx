import { Suspense, useState, useEffect } from 'react';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { subscribeQueryPolling } from '@/lib/sharedQueryPolling';
import { dashboardSummaryQuery } from '@/lib/dashboardSummaryQuery';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminSecondaryGate } from '@/lib/requestGate';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ShoppingCart,
  Package,
  Users,
  AlertTriangle,
  CheckCircle,
  Truck,
  Clock,
  PackageX,
  CreditCard,
  Wallet,
  PhoneCall,
  Plus,
  FileText,
  DollarSign,
  Target,
  ArrowRight,
  Sun,
  Moon,
  Sunset,
  RefreshCw,
  Bell,
  PackagePlus,
  Boxes,
  ChevronDown,
} from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import KpiCard from '@/components/admin/dashboard/KpiCard';
import { BestSellers, OrderFunnel, OrderSources } from '@/components/admin/dashboard/DashboardPanels';
import { useBestSellers, useDashboardAnalytics, type DashboardRange } from '@/hooks/useDashboardAnalytics';
import { useOrderQueues, useStockSummary, useTodayStats } from '@/hooks/useDashboardToday';
import { useAdminAlerts } from '@/hooks/useAdminAlerts';
import { useAuth } from '@/contexts/AuthContext';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useAdminProfile } from '@/hooks/useAdminProfile';
import { Link } from 'react-router-dom';
import { format, startOfDay } from '@/lib/bdDate';
import { useFinanceReport } from '@/hooks/useFinance';



const LOW_STOCK_THRESHOLD = 5;

const DashboardCharts = lazyWithRetry(() => import('@/components/admin/DashboardCharts'));
const OverviewCharts = lazyWithRetry(() => import('@/components/admin/dashboard/OverviewCharts'));

const PERIOD_LABELS: Record<DashboardRange, string> = { '1d': 'today', '7d': '7 days', '30d': '30 days', '90d': '90 days' };

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  shipped: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  returned: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
  partial_delivered: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  abandoned: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  partial_delivered: 'Partial Delivered',
  abandoned: 'Incomplete',
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return { text: 'Good Morning', icon: Sun };
  if (hour < 17) return { text: 'Good Afternoon', icon: Sunset };
  return { text: 'Good Evening', icon: Moon };
};

const getBanglaDate = () => {
  return format(new Date(), 'dd MMMM yyyy, EEEE');
};

const Dashboard = () => {
  const [timeRange, setTimeRange] = useState<DashboardRange>('30d');
  const { user, hasPermission, userRoles } = useAuth();
  const greeting = getGreeting();
  const profile = useAdminProfile();
  const GreetingIcon = greeting.icon;
  const queryClient = useQueryClient();

  // Light polling instead of Realtime postgres_changes (Realtime overloads the small DB).
  useEffect(() => {
    const stops = ['admin-recent-orders', 'admin-dashboard-today']
      .map(key => subscribeQueryPolling(queryClient, key));
    return () => stops.forEach(stop => stop());
  }, [queryClient]);

  // Single aggregated summary: order KPIs + product + customer counts.
  // Replaces the previous three queries that each downloaded/counted rows
  // client-side. Same numbers, one round-trip, computed server-side.
  const { data: summary, isFetching: summaryRefreshing, refetch: refreshSummary } = useQuery({
    ...dashboardSummaryQuery(),
    placeholderData: (prev) => prev,
  });

  const orderStats = summary
    ? {
        total: Number(summary.total || 0),
        todayOrders: Number(summary.todayOrders || 0),
        todaySales: Number(summary.todaySales || 0),
        todayDeliveredRevenue: Number(summary.todayDeliveredRevenue || 0),
        pending: Number(summary.pending || 0),
        pendingValue: Number(summary.pendingValue || 0),
        confirmed: Number(summary.confirmed || 0),
        shipped: Number(summary.shipped || 0),
        delivered: Number(summary.delivered || 0),
        abandoned: Number(summary.abandoned || 0),
        flagged: Number(summary.flagged || 0),
        totalRevenue: Number(summary.totalRevenue || 0),
        aov: Number(summary.aov || 0),
        conversionRate: Number(summary.conversionRate || 0),
      }
    : undefined;



  // Secondary widgets wait for the primary KPI round-trip to come back.
  // Measured: 9 queries fired simultaneously on mount, so the KPI RPC that
  // fills Orders / Revenue / AOV / Conversion competed with 8 secondary
  // requests for the same connection + database. Primary first, rest after.
  const primaryReady = !!summary;

  // Period analytics for the top of the page (KPI cards, charts, funnel, sources, best sellers).
  const { data: analytics, isPending: analyticsLoading } = useDashboardAnalytics(timeRange);
  const { data: bestSellers, isPending: bestSellersLoading } = useBestSellers(timeRange, analytics?.placedOrderIds);
  const periodLabel = PERIOD_LABELS[timeRange];
  const compareText = timeRange === '1d' ? 'vs yesterday' : `vs prev. ${periodLabel}`;
  const { data: queueData } = useOrderQueues(user?.id);
  const queues = queueData?.counts;
  const courierAlerts = queueData?.courierAlerts;
  const { data: alerts } = useAdminAlerts();
  const { data: today, isPending: todayLoading } = useTodayStats(primaryReady);
  const { data: stock, isPending: stockLoading } = useStockSummary(primaryReady);
  const [moreOpen, setMoreOpen] = useState(() => { try { return localStorage.getItem('zb_dash_more') === '1'; } catch { return false; } });
  const toggleMore = (v: boolean) => { setMoreOpen(v); try { localStorage.setItem('zb_dash_more', v ? '1' : '0'); } catch { /* private mode */ } };
  const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;

  // Today's profit: orders delivered today, after product cost, packaging, courier charge and COD fee (server-side).
  const canSeeProfit = hasPermission('accounting.view') || userRoles.includes('admin');
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const { data: todayProfit, isPending: todayProfitLoading } = useFinanceReport({ startDate: todayKey, endDate: todayKey }, { enabled: primaryReady && canSeeProfit });

  // Recent orders
  const { data: recentOrders, isPending: recentOrdersLoading } = useQuery({
    queryKey: ['admin-recent-orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, total, status, created_at')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(6);

      if (error) throw error;
      return data;
    },
  });

  // Product counts come from the aggregated summary (no extra requests).
  const productStats = summary
    ? {
        total: Number(summary.products || 0),
        featured: Number(summary.featuredProducts || 0),
      }
    : undefined;

  const { data: lowStockItems, isPending: lowStockLoading } = useQuery({
    enabled: primaryReady,
    queryKey: ['admin-low-stock'],
    queryFn: () => adminSecondaryGate(async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(`
          id,
          stock,
          product_id,
          size:sizes(name),
          color:colors(name),
          products!inner (
            id,
            name_en,
            slug,
            is_active
          )
        `)
        .eq('products.is_active', true)
        .lte('stock', LOW_STOCK_THRESHOLD)
        .order('stock', { ascending: true })
        .limit(5);

      if (error) throw error;
      return data;
    }),
  });

  // Customer counts come from the aggregated summary (no extra requests).
  const customerStats = summary
    ? {
        total: Number(summary.customersTotal || 0),
        blocked: Number(summary.customersBlocked || 0),
      }
    : undefined;

  // Order limit blocked stats
  const { data: orderLimitStats, isPending: orderLimitLoading } = useQuery({
    enabled: primaryReady,
    queryKey: ['admin-order-limit-stats'],
    queryFn: () => adminSecondaryGate(async () => {
      const today = startOfDay(new Date());
      // Sequential inside one gate slot: three tiny counts, no connection burst.
      const totalResult = await supabase.from('order_limit_notifications').select('id', { count: 'exact', head: true });
      const pendingResult = await supabase.from('order_limit_notifications').select('id', { count: 'exact', head: true }).eq('is_sent', false);
      const todayResult = await supabase.from('order_limit_notifications').select('id', { count: 'exact', head: true }).gte('notified_at', today.toISOString());

      return {
        total: totalResult.count || 0,
        pendingNotify: pendingResult.count || 0,
        today: todayResult.count || 0,
      };
    }),
  });

  // Advance payment statistics
  const { data: advancePaymentStats, isPending: advancePaymentLoading } = useQuery({
    enabled: primaryReady,
    queryKey: ['admin-advance-payment-stats'],
    queryFn: () => adminSecondaryGate(async () => {
      const { data: orders, error } = await supabase
        .from('orders')
        .select('advance_payment_status, advance_payment_amount')
        .eq('is_deleted', false)
        .neq('advance_payment_status', 'not_required');

      if (error) throw error;

      const pending = orders?.filter((o) => o.advance_payment_status === 'pending') || [];
      const paid = orders?.filter((o) => o.advance_payment_status === 'paid') || [];
      const failed = orders?.filter((o) => o.advance_payment_status === 'failed') || [];

      const pendingAmount = pending.reduce((sum, o) => sum + Number(o.advance_payment_amount || 0), 0);
      const paidAmount = paid.reduce((sum, o) => sum + Number(o.advance_payment_amount || 0), 0);

      return {
        pending: pending.length,
        paid: paid.length,
        failed: failed.length,
        total: orders?.length || 0,
        pendingAmount,
        paidAmount,
      };
    }),
  });

  // Recent pending advance payment orders
  const { data: pendingAdvanceOrders, isPending: pendingAdvanceLoading } = useQuery({
    enabled: primaryReady,
    queryKey: ['admin-pending-advance-orders'],
    queryFn: () => adminSecondaryGate(async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, advance_payment_amount, created_at, status')
        .eq('is_deleted', false)
        .eq('advance_payment_status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) throw error;
      return data;
    }),
  });

  // Recent failed advance payment orders
  const { data: failedAdvanceOrders, isPending: failedAdvanceLoading } = useQuery({
    enabled: primaryReady,
    queryKey: ['admin-failed-advance-orders'],
    queryFn: () => adminSecondaryGate(async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, advance_payment_amount, created_at, status')
        .eq('is_deleted', false)
        .eq('advance_payment_status', 'failed')
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) throw error;
      return data;
    }),
  });

  // The few things checked many times a day; the full queues live on the Orders page.
  const courierAlertHint = courierAlerts
    ? Object.entries({ ...courierAlerts.byQueue, ...(courierAlerts.notes ? { notes: courierAlerts.notes } : {}) })
      .map(([k, n]) => `${n} ${({ booking_issues: 'booking issue', delivery_pending: 'delivery to approve', returning: 'returning', courier_unknown: 'without update', notes: 'with courier note' } as Record<string, string>)[k] ?? k}`).join(', ')
    : '';
  const attention = [
    { key: 'new', label: 'New orders', icon: Bell, count: queues?.new, to: '/admin/orders?stage=new', tone: 'amber' },
    { key: 'incomplete', label: 'Incomplete', icon: Clock, count: alerts?.incompleteTotal, to: '/admin/orders?tab=abandoned', tone: 'cyan' },
    ...((alerts?.followUpDue || 0) > 0 ? [{ key: 'follow_up', label: 'Calls due', icon: PhoneCall, count: alerts?.followUpDue, to: '/admin/orders?stage=follow_up', tone: 'red' }] : []),
    { key: 'to_book', label: 'To ship', icon: Package, count: queues?.to_book, to: '/admin/orders?stage=to_book', tone: 'blue' },
    { key: 'in_transit', label: 'In transit', icon: Truck, count: queueData?.courierLoading ? undefined : queues?.in_transit, to: '/admin/orders?stage=in_transit', tone: 'violet' },
    { key: 'delivered', label: 'Delivered today', icon: CheckCircle, count: today?.deliveredToday, to: '/admin/orders?stage=delivered_today', tone: 'green' },
    { key: 'courier', label: 'Courier alerts', icon: AlertTriangle, count: queueData?.courierLoading ? undefined : courierAlerts?.total,
      to: '/admin/orders?stage=courier_alerts', tone: 'red', hint: courierAlertHint },
  ];
  const attentionTotal = attention.filter((t) => ['new', 'incomplete', 'follow_up', 'to_book', 'courier'].includes(t.key)).reduce((n, t) => n + (t.count || 0), 0);

  const shortcuts = [
    { label: 'New Order', icon: Plus, to: '/admin/orders?create=1', primary: true },
    { label: 'Add Product', icon: PackagePlus, to: '/admin/products/new' },
    { label: 'Orders', icon: ShoppingCart, to: '/admin/orders' },
    { label: 'Inventory', icon: Boxes, to: '/admin/inventory' },
    { label: 'Customers', icon: Users, to: '/admin/customers' },
    ...(hasPermission('accounting.view') ? [{ label: 'Reports', icon: FileText, to: '/admin/reports' }] : []),
  ];

  return (
    <AdminLayout>
      <div className="space-y-4 sm:space-y-5">
        {/* ① Greeting, range and shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">
              <GreetingIcon className="h-5 w-5 shrink-0 text-amber-500 sm:h-6 sm:w-6" />
              <span className="truncate">{greeting.text}, {profile.name}</span>
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">{getBanglaDate()}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" className="h-9 w-9" disabled={summaryRefreshing} aria-label="Refresh" title="Refresh"
              onClick={() => { void refreshSummary({ cancelRefetch: false }); void queryClient.invalidateQueries({ queryKey: ['admin-dashboard-analytics'] }); void queryClient.invalidateQueries({ queryKey: ['admin-dashboard-today'] }); void queryClient.invalidateQueries({ queryKey: ['admin-orders'] }); }}>
              <RefreshCw className={`h-4 w-4 ${summaryRefreshing ? 'animate-spin' : ''}`} />
            </Button>
            <Select value={timeRange} onValueChange={(v) => setTimeRange(v as DashboardRange)}>
              <SelectTrigger className="h-9 w-[112px]" aria-label="Period"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1d">Today</SelectItem>
                <SelectItem value="7d">7 days</SelectItem>
                <SelectItem value="30d">30 days</SelectItem>
                <SelectItem value="90d">90 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <nav aria-label="Shortcuts" className="grid grid-cols-3 gap-2 xl:grid-cols-6">
          {shortcuts.map((a) => (
            <Link key={a.to} to={a.to}
              className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-[11px] font-medium transition-colors sm:flex-row sm:gap-2 sm:py-2.5 sm:text-sm ${a.primary ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-background hover:border-primary/50 hover:text-primary'}`}>
              <a.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{a.label}</span>
            </Link>
          ))}
        </nav>

        {/* ② Needs attention */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 p-3 pb-2 sm:p-4 sm:pb-2">
            <CardTitle className="text-sm font-semibold sm:text-base">Needs attention</CardTitle>
            <span className="text-xs text-muted-foreground">{queues ? (attentionTotal ? `${attentionTotal} waiting` : 'All clear') : 'Loading…'}</span>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 p-3 pt-0 sm:p-4 sm:pt-0 lg:grid-cols-6 xl:grid-cols-7">
            {attention.map((t) => <AttentionTile key={t.key} {...t} />)}
          </CardContent>
        </Card>

        {/* ③ Today */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          <TodayTile label="Orders today" icon={ShoppingCart} loading={todayLoading} value={today ? today.orders.toLocaleString() : '—'}
            sub={alerts ? `${alerts.incomplete24h} incomplete in 24h` : undefined} to="/admin/orders" />
          <TodayTile label="Today's order value" icon={Wallet} loading={todayLoading} value={today ? taka(today.placedValue) : '—'}
            sub={today ? `Confirmed ${taka(today.confirmedValue)}` : undefined} />
          <TodayTile label="Confirmed today" icon={CheckCircle} loading={todayLoading} value={today ? today.confirmedToday.toLocaleString() : '—'} sub="Orders confirmed today" />
          {canSeeProfit ? (
            <TodayTile label="Today's profit" icon={DollarSign} loading={todayProfitLoading} value={taka(todayProfit?.order_profit || 0)}
              sub={`${todayProfit?.delivered_orders ?? 0} delivered · sales ${taka(todayProfit?.revenue || 0)}`} to="/admin/accounting" />
          ) : (
            <TodayTile label="Delivered today" icon={DollarSign} loading={todayLoading} value={today ? today.deliveredToday.toLocaleString() : '—'} sub="Parcels delivered" />
          )}
        </div>

        {/* ④ Period KPIs */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          <KpiCard title="Booked sales" icon={Wallet} kpi={analytics?.revenue} format={taka} loading={analyticsLoading} compareText={compareText}
            hint={analytics ? `Avg. order ${taka(analytics.aov.value)}` : undefined} />
          <KpiCard title="Orders" icon={ShoppingCart} kpi={analytics?.orders} format={(n) => n.toLocaleString()} loading={analyticsLoading} compareText={compareText} />
          <KpiCard title="New Customers" icon={Users} kpi={analytics?.customers} format={(n) => n.toLocaleString()} loading={analyticsLoading} compareText={compareText} />
          <KpiCard title="Delivery Success" icon={Target} kpi={analytics?.deliverySuccess} format={(n) => `${n}%`} loading={analyticsLoading} compareText={compareText}
            changeUnit=" pts" hint="Delivered ÷ finished by courier" />
        </div>

        {/* ⑤ Revenue / orders chart and status donut */}
        <Suspense fallback={<div className="grid grid-cols-1 gap-4 lg:grid-cols-3"><Skeleton className="h-[300px] lg:col-span-2" /><Skeleton className="h-[300px]" /></div>}>
          <OverviewCharts data={analytics} loading={analyticsLoading} periodLabel={periodLabel} />
        </Suspense>

        {/* ⑥ Stock  +  ⑧ Recent orders */}
        <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
              <CardTitle className="text-base">Stock</CardTitle>
              <Link to="/admin/inventory" className="text-xs font-medium text-primary hover:underline">Inventory</Link>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0">
              <div className="grid grid-cols-4 gap-1.5 text-center">
                {[
                  { label: 'Products', value: productStats ? `${productStats.total}` : '—', to: '/admin/products', cls: 'bg-muted' },
                  { label: 'In stock', value: stock ? stock.inStock : '—', to: '/admin/inventory', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
                  { label: 'Low', value: stock ? stock.low : '—', to: '/admin/inventory?filter=low', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
                  { label: 'Out', value: stock ? stock.out : '—', to: '/admin/inventory?filter=out', cls: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' },
                ].map((c) => (
                  <Link key={c.label} to={c.to} className={`rounded-lg px-1 py-2 hover:ring-1 hover:ring-primary/40 ${c.cls}`}>
                    <div className="text-lg font-bold tabular-nums">{stockLoading && c.label !== 'Products' ? '…' : c.value}</div>
                    <div className="text-[11px] text-muted-foreground">{c.label}</div>
                  </Link>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">Counted per size/colour; low = 1–5 left. {productStats ? `${productStats.featured} featured products.` : ''}</p>
              {lowStockLoading ? <Skeleton className="h-24 w-full" /> : lowStockItems && lowStockItems.length > 0 ? (
                <ul className="divide-y rounded-lg border">
                  {lowStockItems.map((item: any) => {
                    const variantLabel = [item.size?.name, item.color?.name].filter(Boolean).join(' / ') || 'Default';
                    return (
                      <li key={item.id} className="flex items-center gap-2 px-2.5 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{(item.products as { name_en: string }).name_en}</span>
                          <span className="text-xs text-muted-foreground">{variantLabel}</span>
                        </span>
                        <Badge variant={item.stock === 0 ? 'destructive' : 'secondary'} className="shrink-0">{item.stock === 0 ? 'Out' : `${item.stock} left`}</Badge>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="flex items-center gap-2 rounded-lg border px-3 py-3 text-sm text-muted-foreground"><CheckCircle className="h-4 w-4 text-emerald-500" />All products are well stocked</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
              <CardTitle className="text-base">Recent Orders</CardTitle>
              <Link to="/admin/orders" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRight className="h-3 w-3" /></Link>
            </CardHeader>
            <CardContent className="p-0">
              {recentOrdersLoading ? <div className="p-4"><Skeleton className="h-48 w-full" /></div> : recentOrders && recentOrders.length > 0 ? (
                <ul className="divide-y">
                  {recentOrders.map((order) => (
                    <li key={order.id}>
                      <Link to={`/admin/orders?q=${encodeURIComponent(order.order_number)}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                        <span className="w-12 shrink-0 font-mono text-sm font-medium text-primary">#{order.order_number}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{order.customer_name}</span>
                          <span className="block text-[11px] text-muted-foreground">{format(new Date(order.created_at), 'MMM dd, HH:mm')}</span>
                        </span>
                        <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium min-[400px]:inline-flex ${STATUS_BADGE_CLASSES[order.status] || ''}`}>
                          {STATUS_LABELS[order.status] || order.status}
                        </span>
                        <span className="w-16 shrink-0 text-right text-sm font-medium tabular-nums">৳{Number(order.total).toLocaleString()}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <div className="p-6 text-center text-sm text-muted-foreground">No orders yet</div>}
            </CardContent>
          </Card>
        </div>

        {/* ⑦ Funnel, sources, best sellers — swipe on phones */}
        <div className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-3">
          <div className="w-[85%] shrink-0 snap-start md:w-auto"><OrderFunnel data={analytics} loading={analyticsLoading} periodLabel={periodLabel} /></div>
          <div className="w-[85%] shrink-0 snap-start md:w-auto"><OrderSources data={analytics} loading={analyticsLoading} periodLabel={periodLabel} /></div>
          <div className="w-[85%] shrink-0 snap-start md:col-span-2 md:w-auto xl:col-span-1"><BestSellers rows={bestSellers} loading={bestSellersLoading} periodLabel={periodLabel} /></div>
        </div>

        {/* ⑨ More reports (folded) */}
        <Collapsible open={moreOpen} onOpenChange={toggleMore}>
          <CollapsibleTrigger asChild>
            <button type="button" className="flex w-full items-center justify-between rounded-lg border bg-background px-4 py-3 text-left hover:bg-muted/50">
              <span>
                <span className="block text-sm font-semibold">More reports</span>
                <span className="block text-xs text-muted-foreground">All-time totals, delivery zones, advance payments, order limits</span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-4">
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-base">All time</CardTitle></CardHeader>
              <CardContent className="space-y-3 p-4 pt-0">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  <MiniStat label="Total orders" value={orderStats?.total ?? '—'} sub={`${orderStats?.todayOrders ?? 0} today`} />
                  <MiniStat label="Total revenue" value={taka(orderStats?.totalRevenue || 0)} sub="From delivered orders" />
                  <MiniStat label="Avg. order value" value={taka(orderStats?.aov || 0)} sub="Per order" />
                  <MiniStat label="Conversion" value={`${orderStats?.conversionRate || 0}%`} sub="Delivered ÷ total" />
                  <MiniStat label="Customers" value={customerStats?.total ?? '—'} sub={`${customerStats?.blocked ?? 0} blocked`} to="/admin/customers" />
                  <MiniStat label="Incomplete" value={orderStats?.abandoned ?? '—'} sub="Potential recovery" to="/admin/orders?tab=abandoned" />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {[
                    ['Pending', orderStats?.pending, 'pending'], ['Confirmed', orderStats?.confirmed, 'confirmed'], ['Shipped', orderStats?.shipped, 'shipped'],
                    ['Delivered', orderStats?.delivered, 'delivered'],
                  ].map(([label, n, st]) => (
                    <Link key={String(st)} to={`/admin/orders?status=${st}`} className={`rounded-full px-2.5 py-1 font-medium ${STATUS_BADGE_CLASSES[String(st)]}`}>{label} {n ?? '—'}</Link>
                  ))}
                  <span className="rounded-full bg-muted px-2.5 py-1 font-medium">Flagged {orderStats?.flagged ?? '—'}</span>
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
                  <CardTitle className="flex items-center gap-2 text-base"><CreditCard className="h-4 w-4" />Advance payments</CardTitle>
                  {(advancePaymentStats?.pending || 0) > 0 && <Link to="/admin/orders?advance_payment=pending" className="text-xs font-medium text-primary hover:underline">View pending</Link>}
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  {advancePaymentLoading ? <Skeleton className="h-16 w-full" /> : (advancePaymentStats?.total || 0) > 0 ? (
                    <>
                      <div className="grid grid-cols-4 gap-1.5">
                        <MiniStat label="Pending" value={advancePaymentStats?.pending || 0} sub={taka(advancePaymentStats?.pendingAmount || 0)} />
                        <MiniStat label="Paid" value={advancePaymentStats?.paid || 0} sub={taka(advancePaymentStats?.paidAmount || 0)} />
                        <MiniStat label="Failed" value={advancePaymentStats?.failed || 0} />
                        <MiniStat label="Required" value={advancePaymentStats?.total || 0} />
                      </div>
                      {[...(pendingAdvanceOrders || []).map((o) => ({ ...o, kind: 'pending' })), ...(failedAdvanceOrders || []).map((o) => ({ ...o, kind: 'failed' }))].length > 0 && (
                        <ul className="divide-y rounded-lg border">
                          {[...(pendingAdvanceOrders || []).map((o) => ({ ...o, kind: 'pending' })), ...(failedAdvanceOrders || []).map((o) => ({ ...o, kind: 'failed' }))].map((o) => (
                            <li key={o.id}>
                              <Link to={`/admin/orders?advance_payment=${o.kind}`} className="flex items-center gap-2 px-2.5 py-2 text-sm hover:bg-muted/50">
                                <span className="font-mono">#{o.order_number}</span>
                                <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.customer_name}</span>
                                <Badge variant={o.kind === 'failed' ? 'destructive' : 'outline'} className="text-xs">{o.kind === 'failed' ? 'Failed' : 'Pending'}</Badge>
                                <span className="tabular-nums">৳{Number(o.advance_payment_amount || 0).toLocaleString()}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      {(pendingAdvanceLoading || failedAdvanceLoading) && <Skeleton className="h-10 w-full" />}
                    </>
                  ) : <p className="py-2 text-sm text-muted-foreground">No advance payments required yet.</p>}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
                  <CardTitle className="flex items-center gap-2 text-base"><PackageX className="h-4 w-4" />Order limits</CardTitle>
                  <Link to="/admin/settings?tab=order-limits" className="text-xs font-medium text-primary hover:underline">Settings</Link>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  {orderLimitLoading ? <Skeleton className="h-16 w-full" /> : (
                    <div className="grid grid-cols-3 gap-1.5">
                      <MiniStat label="Blocked" value={orderLimitStats?.total || 0} sub={`${orderLimitStats?.today || 0} today`} />
                      <MiniStat label="SMS pending" value={orderLimitStats?.pendingNotify || 0} sub="Not yet sent" />
                      <MiniStat label="Notified" value={(orderLimitStats?.total || 0) - (orderLimitStats?.pendingNotify || 0)} sub="Cooldown SMS sent" />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {moreOpen && (
              <Suspense fallback={<Skeleton className="h-[240px] w-full" />}>
                <DashboardCharts timeRange={timeRange === '1d' ? '7d' : timeRange} />
              </Suspense>
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>
    </AdminLayout>
  );
};

const TONES: Record<string, string> = {
  amber: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  cyan: 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200',
  blue: 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  red: 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200',
  orange: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200',
  green: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  violet: 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200',
};

/** One work queue: big count, short label; coloured only when something is waiting. */
function AttentionTile({ label, icon: Icon, count, to, tone, hint }: { label: string; icon: React.ElementType; count?: number; to: string; tone: string; hint?: string }) {
  const active = (count || 0) > 0;
  return (
    <Link to={to} title={hint || undefined} className={`flex min-w-0 flex-col gap-0.5 rounded-lg border p-2 transition-shadow hover:shadow-sm sm:p-2.5 ${active ? TONES[tone] : 'bg-muted/30 text-muted-foreground'}`}>
      <span className="flex items-center justify-between gap-1">
        <span className="text-lg font-bold tabular-nums sm:text-xl">{count ?? '—'}</span>
        <Icon className="h-4 w-4 shrink-0 opacity-70" />
      </span>
      <span className="truncate text-[11px] font-medium sm:text-xs">{label}</span>
    </Link>
  );
}

function TodayTile({ label, icon: Icon, value, sub, loading, to, className = '' }: { label: string; icon: React.ElementType; value: string; sub?: string; loading?: boolean; to?: string; className?: string }) {
  const body = (
    <Card className={`h-full transition-shadow hover:shadow-sm ${className}`}>
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
          <Icon className="h-4 w-4 shrink-0 text-primary" />
        </div>
        {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p>}
        {sub && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
  return to ? <Link to={to} className={className}>{body}</Link> : body;
}

function MiniStat({ label, value, sub, to }: { label: string; value: React.ReactNode; sub?: string; to?: string }) {
  const body = (
    <div className="h-full rounded-lg border bg-muted/30 p-2">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-base font-bold tabular-nums">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} className="block hover:opacity-80">{body}</Link> : body;
}

export default Dashboard;
