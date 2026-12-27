import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  ACTIVE_STATUSES as LIFECYCLE_ACTIVE_STATUSES,
  isCancelledOrReturned,
  isDeliveredStatus,
} from '@/lib/orderLifecycle';


import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AlertTriangle, Copy, CheckCircle, XCircle, RotateCcw, TrendingUp } from 'lucide-react';
import ReportDateFilter, { getPresetRange } from './ReportDateFilter';
import { useCustomerExport } from '@/lib/dataExport';
import type { DateRange } from '@/hooks/useReports';
import { exportToCsv } from '@/lib/exportCsv';
import { format , bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, LineChart, Line, PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

interface Props {
  dateRange: DateRange;
  onDateChange: (range: DateRange) => void;
}

interface DuplicateEntry {
  phone: string;
  customerName: string;
  productName: string;
  productId: string;
  orderCount: number;
  activeCount: number;
  cancelledCount: number;
  deliveredCount: number;
  orders: {
    orderId: string;
    orderNumber: string;
    status: string;
    total: number;
    createdAt: string;
  }[];
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  processing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400',
  packed: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400',
  shipped: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  shipping: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  returned: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
  partial_delivered: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
};

// Legacy/defensive statuses ('processing','packed','shipping') retained for
// backward-compat with historic data that may still carry courier-side labels.
const ACTIVE_STATUSES: string[] = [
  ...(LIFECYCLE_ACTIVE_STATUSES as string[]),
  'processing',
  'packed',
  'shipping',
];


const DuplicateOrderReportTab = ({ dateRange, onDateChange }: Props) => {
  const { allowed: canExport, guard } = useCustomerExport();
  const [search, setSearch] = useState('');

  const { data: rawData, isLoading } = useQuery({
    queryKey: ['report-duplicate-orders', dateRange],
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from('orders')
        .select('id, order_number, status, customer_phone, customer_name, total, created_at, order_items(product_id, product_name)')
        .eq('is_deleted', false)
        .gte('created_at', bdDayStartIso(dateRange.from))
        .lte('created_at', bdDayEndIso(dateRange.to))
        .order('created_at', { ascending: false });

      if (error) throw error;
      return orders ?? [];
    },
  });

  const duplicates = useMemo<DuplicateEntry[]>(() => {
    if (!rawData) return [];

    const map = new Map<string, {
      phone: string;
      customerName: string;
      productName: string;
      productId: string;
      orders: { orderId: string; orderNumber: string; status: string; total: number; createdAt: string }[];
    }>();

    for (const order of rawData) {
      const items = (order as any).order_items || [];
      for (const item of items) {
        const key = `${order.customer_phone}__${item.product_id}`;
        if (!map.has(key)) {
          map.set(key, {
            phone: order.customer_phone,
            customerName: order.customer_name,
            productName: item.product_name,
            productId: item.product_id,
            orders: [],
          });
        }
        map.get(key)!.orders.push({
          orderId: order.id,
          orderNumber: order.order_number || order.id.slice(0, 8),
          status: order.status,
          total: Number(order.total),
          createdAt: order.created_at,
        });
      }
    }

    return Array.from(map.values())
      .filter(e => e.orders.length >= 2)
      .map(e => ({
        ...e,
        orderCount: e.orders.length,
        activeCount: e.orders.filter(o => ACTIVE_STATUSES.includes(o.status)).length,
        cancelledCount: e.orders.filter(o => isCancelledOrReturned(o.status)).length,
        deliveredCount: e.orders.filter(o => isDeliveredStatus(o.status)).length,
      }))
      .sort((a, b) => b.orderCount - a.orderCount);
  }, [rawData]);

  const filtered = useMemo(() => {
    if (!search) return duplicates;
    const q = search.toLowerCase();
    return duplicates.filter(d =>
      d.phone.includes(q) || d.customerName.toLowerCase().includes(q) || d.productName.toLowerCase().includes(q)
    );
  }, [duplicates, search]);

  const stats = useMemo(() => {
    const totalDuplicateGroups = duplicates.length;
    const totalDuplicateOrders = duplicates.reduce((s, d) => s + d.orderCount, 0);
    const withActiveConflicts = duplicates.filter(d => d.activeCount >= 2).length;
    const cancelledReorders = duplicates.filter(d => d.cancelledCount > 0 && d.activeCount > 0).length;
    const potentialRevenueLoss = duplicates
      .filter(d => d.cancelledCount > 0)
      .reduce((s, d) => s + d.orders.filter(o => isCancelledOrReturned(o.status)).reduce((ss, o) => ss + o.total, 0), 0);

    return { totalDuplicateGroups, totalDuplicateOrders, withActiveConflicts, cancelledReorders, potentialRevenueLoss };
  }, [duplicates]);

  // Daily duplicate trend chart data
  const dailyTrend = useMemo(() => {
    if (!rawData) return [];
    const dayMap = new Map<string, { active: number; cancelled: number; delivered: number }>();
    for (const order of rawData) {
      const day = format(new Date(order.created_at), 'MM/dd');
      if (!dayMap.has(day)) dayMap.set(day, { active: 0, cancelled: 0, delivered: 0 });
      const entry = dayMap.get(day)!;
      if (ACTIVE_STATUSES.includes(order.status)) entry.active++;
      else if (isCancelledOrReturned(order.status)) entry.cancelled++;
      else if (isDeliveredStatus(order.status)) entry.delivered++;
    }
    return Array.from(dayMap.entries())
      .map(([date, counts]) => ({ date, ...counts }))
      .reverse();
  }, [rawData]);

  // Top repeat customers
  const topCustomers = useMemo(() => {
    const custMap = new Map<string, { name: string; phone: string; duplicateGroups: number; totalOrders: number; cancelledOrders: number }>();
    for (const d of duplicates) {
      if (!custMap.has(d.phone)) {
        custMap.set(d.phone, { name: d.customerName, phone: d.phone, duplicateGroups: 0, totalOrders: 0, cancelledOrders: 0 });
      }
      const c = custMap.get(d.phone)!;
      c.duplicateGroups++;
      c.totalOrders += d.orderCount;
      c.cancelledOrders += d.cancelledCount;
    }
    return Array.from(custMap.values())
      .sort((a, b) => b.totalOrders - a.totalOrders)
      .slice(0, 8);
  }, [duplicates]);

  // Status distribution for pie chart
  const statusDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of duplicates) {
      for (const o of d.orders) {
        counts[o.status] = (counts[o.status] || 0) + 1;
      }
    }
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [duplicates]);

  const trendConfig: ChartConfig = {
    active: { label: 'Active', color: 'hsl(var(--chart-1))' },
    cancelled: { label: 'Cancelled', color: 'hsl(var(--chart-2))' },
    delivered: { label: 'Delivered', color: 'hsl(var(--chart-3))' },
  };

  const customerConfig: ChartConfig = {
    totalOrders: { label: 'Total Orders', color: 'hsl(var(--chart-1))' },
    cancelledOrders: { label: 'Cancelled', color: 'hsl(var(--chart-2))' },
  };

  const PIE_COLORS = [
    'hsl(var(--chart-1))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))',
    'hsl(var(--chart-4))', 'hsl(var(--chart-5))',
  ];

  const handleExport = () => {
    const rows = filtered.map(d => ({
      Phone: d.phone,
      Customer: d.customerName,
      Product: d.productName,
      'Total Orders': d.orderCount,
      'Active Orders': d.activeCount,
      'Cancelled/Returned': d.cancelledCount,
      'Delivered': d.deliveredCount,
      'Order Numbers': d.orders.map(o => o.orderNumber).join(', '),
    }));
    exportToCsv(`duplicate-orders-${dateRange.from}-${dateRange.to}`, rows);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ReportDateFilter
        dateRange={dateRange}
        onDateChange={onDateChange}
        search={search}
        onSearchChange={setSearch}
        exportLocked={!canExport}
        onExport={() => guard('duplicate-orders', filtered.length, handleExport)}
      />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <Copy className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Duplicate Groups</span>
            </div>
            <p className="text-2xl font-bold">{stats.totalDuplicateGroups}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Total Orders</span>
            </div>
            <p className="text-2xl font-bold">{stats.totalDuplicateOrders}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span className="text-xs text-muted-foreground">Active Conflicts</span>
            </div>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{stats.withActiveConflicts}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <RotateCcw className="h-4 w-4 text-red-500" />
              <span className="text-xs text-muted-foreground">Cancel → Reorder</span>
            </div>
            <p className="text-2xl font-bold text-red-600 dark:text-red-400">{stats.cancelledReorders}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <XCircle className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Lost Revenue</span>
            </div>
            <p className="text-2xl font-bold">৳{stats.potentialRevenueLoss.toLocaleString()}</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Daily Duplicate Trend */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Daily Duplicate Order Trend</CardTitle>
          </CardHeader>
          <CardContent>
            {dailyTrend.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No data available</p>
            ) : (
              <ChartContainer config={trendConfig} className="aspect-[2/1] w-full">
                <LineChart data={dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} className="fill-muted-foreground" />
                  <YAxis tick={{ fontSize: 10 }} className="fill-muted-foreground" allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line type="monotone" dataKey="active" stroke="var(--color-active)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="cancelled" stroke="var(--color-cancelled)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="delivered" stroke="var(--color-delivered)" strokeWidth={2} dot={false} />
                </LineChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        {/* Top Repeat Customers */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Top Repeat Customers</CardTitle>
          </CardHeader>
          <CardContent>
            {topCustomers.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No data available</p>
            ) : (
              <ChartContainer config={customerConfig} className="aspect-[2/1] w-full">
                <BarChart data={topCustomers} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                  <XAxis type="number" tick={{ fontSize: 10 }} className="fill-muted-foreground" allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} className="fill-muted-foreground" width={80} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="totalOrders" fill="var(--color-totalOrders)" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="cancelledOrders" fill="var(--color-cancelledOrders)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        {/* Status Distribution Pie */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Duplicate Orders by Status</CardTitle>
          </CardHeader>
          <CardContent>
            {statusDistribution.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No data available</p>
            ) : (
              <div className="flex items-center justify-center gap-8">
                <div className="w-[220px] h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={statusDistribution} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={90} innerRadius={50} paddingAngle={2}>
                        {statusDistribution.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <ChartTooltip content={<ChartTooltipContent nameKey="status" />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-col gap-2">
                  {statusDistribution.map((s, idx) => (
                    <div key={s.status} className="flex items-center gap-2 text-xs">
                      <div className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                      <span className="capitalize text-muted-foreground">{s.status}</span>
                      <span className="font-medium ml-auto">{s.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Duplicate Order Details</CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle className="h-10 w-10 mx-auto mb-2 text-emerald-500" />
              <p className="font-medium">No duplicate orders found</p>
              <p className="text-xs mt-1">No customer ordered the same product multiple times in this period</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Customer</TableHead>
                    <TableHead className="text-xs">Phone</TableHead>
                    <TableHead className="text-xs">Product</TableHead>
                    <TableHead className="text-xs text-center">Orders</TableHead>
                    <TableHead className="text-xs">Statuses</TableHead>
                    <TableHead className="text-xs">Order Numbers</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.slice(0, 50).map((d, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-sm font-medium">{d.customerName}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{d.phone}</TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate">{d.productName}</TableCell>
                      <TableCell className="text-center">
                        <Badge variant={d.activeCount >= 2 ? 'destructive' : 'secondary'} className="text-xs">
                          {d.orderCount}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {d.orders.map((o, j) => (
                            <span key={j} className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_BADGE[o.status] || 'bg-muted text-muted-foreground'}`}>
                              {o.status}
                            </span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {d.orders.map((o, j) => (
                            <Link
                              key={j}
                              to={`/admin/orders?search=${o.orderNumber}`}
                              className="text-xs text-primary hover:underline"
                            >
                              #{o.orderNumber}
                            </Link>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {filtered.length > 50 && (
                <p className="text-xs text-muted-foreground text-center mt-3">
                  Showing 50 of {filtered.length} results
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default DuplicateOrderReportTab;
