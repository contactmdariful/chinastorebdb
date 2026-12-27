import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { useSearchParams } from 'react-router-dom';
import SourcesTab from '@/components/admin/reports/SourcesTab';
import RecoveryTab from '@/components/admin/reports/RecoveryTab';
import CancelReasonsTab from '@/components/admin/reports/CancelReasonsTab';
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
import { REPORT_PAGES as items, DEFAULT_REPORT_TAB as DEFAULT_TAB } from '@/components/admin/reports/reportPages';


const Reports = () => {
  const [dateRange, setDateRange] = useState<DateRange>(getPresetRange('month'));
  const [params] = useSearchParams();
  // The pages are listed in the main sidebar (Analytics); this page only shows the one in ?tab=.
  const tab = items.some((t) => t.key === params.get('tab')) ? (params.get('tab') as string) : DEFAULT_TAB;
  const current = items.find((t) => t.key === tab)!;

  return (
    <AdminLayout>
      <AdminPageHeader title={current.label} description={current.hint} />

      <main className="min-w-0">
        {tab === 'overview' && <OverviewTab />}
        {tab === 'pnl' && <ProfitLossTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'adsprofit' && <AdsProfitTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'products' && <ProductsProfitTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'courier' && <CourierMoneyTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'close' && <MonthCloseTab />}
        {tab === 'sources' && <SourcesTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'recovery' && <RecoveryTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'cancels' && <CancelReasonsTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'sales' && <SalesReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'stock' && <StockReportTab />}
        {tab === 'customers' && <CustomerReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'returns' && <ReturnsReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'couriers' && <CourierOutcomeTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'expenses' && <ExpenseReportTab dateRange={dateRange} onDateChange={setDateRange} />}
        {tab === 'duplicates' && <DuplicateOrderReportTab dateRange={dateRange} onDateChange={setDateRange} />}
      </main>
    </AdminLayout>
  );
};

export default Reports;
