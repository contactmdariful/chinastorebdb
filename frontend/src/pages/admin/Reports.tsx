import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { LayoutDashboard, Lock, TrendingUp, Boxes, BarChart3, ShoppingCart, Package, Users, RotateCcw, Receipt, Copy, Truck, Megaphone } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import SourcesTab from '@/components/admin/reports/SourcesTab';
import { getPresetRange } from '@/components/admin/reports/ReportDateFilter';
import type { DateRange } from '@/hooks/useReports';
import OverviewTab from '@/components/admin/reports/OverviewTab';
import ProfitLossTab from '@/components/admin/reports/ProfitLossTab';
import SalesReportTab from '@/components/admin/reports/SalesReportTab';
import StockReportTab from '@/components/admin/reports/StockReportTab';
import CustomerReportTab from '@/components/admin/reports/CustomerReportTab';
import ReturnsReportTab from '@/components/admin/reports/ReturnsReportTab';
import ExpenseReportTab from '@/components/admin/reports/ExpenseReportTab';
import DuplicateOrderReportTab from '@/components/admin/reports/DuplicateOrderReportTab';
import ProductsProfitTab from '@/components/admin/reports/ProductsProfitTab';
import AdsProfitTab from '@/components/admin/reports/AdsProfitTab';
import CourierMoneyTab from '@/components/admin/reports/CourierMoneyTab';
import MonthCloseTab from '@/components/admin/reports/MonthCloseTab';
import CourierOutcomeTab from '@/components/admin/reports/CourierOutcomeTab';

const groups = [
  { title: 'Money', items: [
    { key: 'overview', label: 'Overview', hint: 'How are we doing?', icon: LayoutDashboard },
    { key: 'pnl', label: 'Profit & Loss', hint: 'Every cost, by day / week / month', icon: BarChart3 },
    { key: 'adsprofit', label: 'Ads profit', hint: 'What each campaign and ad earned after its cost', icon: TrendingUp },
    { key: 'products', label: 'Products', hint: 'Which products make money', icon: Boxes },
    { key: 'courier', label: 'Courier & cash', hint: 'Delivery cost and what Steadfast owes you', icon: Truck },
    { key: 'expenses', label: 'Expenses', hint: 'Where money goes', icon: Receipt },
    { key: 'close', label: 'Month close', hint: 'Check the month and close it', icon: Lock },
  ] },
  { title: 'Orders & stock', items: [
    { key: 'sales', label: 'Sales', hint: 'Orders and products sold', icon: ShoppingCart },
    { key: 'sources', label: 'Sources & Ads', hint: 'Which ads bring orders, Meta connection', icon: Megaphone },
    { key: 'couriers', label: 'Courier outcomes', hint: 'Delivered / returned by courier', icon: Truck },
    { key: 'returns', label: 'Returns', hint: 'Parcels that came back', icon: RotateCcw },
    { key: 'stock', label: 'Stock', hint: 'What is on the shelf', icon: Package },
  ] },
  { title: 'Customers', items: [
    { key: 'customers', label: 'Customers', hint: 'Who buys', icon: Users },
    { key: 'duplicates', label: 'Duplicates', hint: 'Repeat orders to check', icon: Copy },
  ] },
];
const items = groups.flatMap((g) => g.items);
// Old links used ?tab=… with the same keys; the first page is now Overview.
const DEFAULT_TAB = 'overview';

const Reports = () => {
  const [dateRange, setDateRange] = useState<DateRange>(getPresetRange('month'));
  const [params, setParams] = useSearchParams();
  const tab = items.some((t) => t.key === params.get('tab')) ? (params.get('tab') as string) : DEFAULT_TAB;
  const go = (key: string) => setParams((p) => { p.set('tab', key); return p; }, { replace: false });
  const current = items.find((t) => t.key === tab)!;

  return (
    <AdminLayout>
      <AdminPageHeader title={current.label} description={current.hint} />

      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <nav aria-label="Reports" className="hidden w-52 shrink-0 space-y-4 md:sticky md:top-4 md:block">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
              <ul className="space-y-0.5">
                {g.items.map((i) => (
                  <li key={i.key}>
                    <button type="button" onClick={() => go(i.key)} aria-current={tab === i.key ? 'page' : undefined}
                      className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors', tab === i.key ? 'bg-primary/10 font-medium text-primary' : 'text-foreground/80 hover:bg-muted')}>
                      <i.icon className="h-4 w-4 shrink-0" />{i.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="md:hidden">
          <Select value={tab} onValueChange={go}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {groups.map((g) => (
                <SelectGroup key={g.title}>
                  <SelectLabel>{g.title}</SelectLabel>
                  {g.items.map((i) => <SelectItem key={i.key} value={i.key}>{i.label}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <main className="min-w-0 flex-1">
          {tab === 'overview' && <OverviewTab />}
          {tab === 'pnl' && <ProfitLossTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'adsprofit' && <AdsProfitTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'products' && <ProductsProfitTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'courier' && <CourierMoneyTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'close' && <MonthCloseTab />}
          {tab === 'sources' && <SourcesTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'sales' && <SalesReportTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'stock' && <StockReportTab />}
          {tab === 'customers' && <CustomerReportTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'returns' && <ReturnsReportTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'couriers' && <CourierOutcomeTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'expenses' && <ExpenseReportTab dateRange={dateRange} onDateChange={setDateRange} />}
          {tab === 'duplicates' && <DuplicateOrderReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        </main>
      </div>
    </AdminLayout>
  );
};

export default Reports;
