import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BarChart3, ShoppingCart, Package, Users, RotateCcw, Receipt, Copy, Truck } from 'lucide-react';
import { getPresetRange } from '@/components/admin/reports/ReportDateFilter';
import type { DateRange } from '@/hooks/useReports';
import ProfitLossTab from '@/components/admin/reports/ProfitLossTab';
import SalesReportTab from '@/components/admin/reports/SalesReportTab';
import StockReportTab from '@/components/admin/reports/StockReportTab';
import CustomerReportTab from '@/components/admin/reports/CustomerReportTab';
import ReturnsReportTab from '@/components/admin/reports/ReturnsReportTab';
import ExpenseReportTab from '@/components/admin/reports/ExpenseReportTab';
import DuplicateOrderReportTab from '@/components/admin/reports/DuplicateOrderReportTab';
import CourierOutcomeTab from '@/components/admin/reports/CourierOutcomeTab';

const tabs = [
  { key: 'pnl', label: 'Profit & Loss', icon: BarChart3 },
  { key: 'sales', label: 'Sales', icon: ShoppingCart },
  { key: 'stock', label: 'Stock', icon: Package },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'couriers', label: 'Courier Outcomes', icon: Truck },
  { key: 'returns', label: 'Returns', icon: RotateCcw },
  { key: 'expenses', label: 'Expenses', icon: Receipt },
  { key: 'duplicates', label: 'Duplicates', icon: Copy },
];

const Reports = () => {
  const [dateRange, setDateRange] = useState<DateRange>(getPresetRange('month'));

  return (
    <AdminLayout>
      <AdminPageHeader title="Reports" description="View and export business reports" />

      <Tabs defaultValue="pnl" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/50 p-1">
          {tabs.map(t => (
            <TabsTrigger key={t.key} value={t.key} className="gap-1.5 text-xs data-[state=active]:bg-background">
              <t.icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="pnl"><ProfitLossTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="sales"><SalesReportTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="stock"><StockReportTab /></TabsContent>
        <TabsContent value="customers"><CustomerReportTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="returns"><ReturnsReportTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="couriers"><CourierOutcomeTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="expenses"><ExpenseReportTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
        <TabsContent value="duplicates"><DuplicateOrderReportTab dateRange={dateRange} onDateChange={setDateRange} /></TabsContent>
      </Tabs>
    </AdminLayout>
  );
};

export default Reports;
