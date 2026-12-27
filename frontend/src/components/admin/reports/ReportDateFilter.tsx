import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Calendar, Download, FileText, Search } from 'lucide-react';
import { format, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths } from '@/lib/bdDate';
import type { DateRange } from '@/hooks/useReports';

type Preset = 'today' | 'week' | 'month' | 'last_month' | 'custom';

interface Props {
  dateRange: DateRange;
  onDateChange: (range: DateRange) => void;
  search: string;
  onSearchChange: (v: string) => void;
  onExport: () => void;
  onExportPdf?: () => void;
  /** Customer data in this report: the buttons are off for people without the download permission. */
  exportLocked?: boolean;
  exportLabel?: string;
  hideSearch?: boolean;
}

const presets: { key: Preset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'custom', label: 'Custom' },
];

function getPresetRange(preset: Preset): DateRange {
  const now = new Date();
  switch (preset) {
    case 'today':
      return { from: format(startOfDay(now), 'yyyy-MM-dd'), to: format(endOfDay(now), 'yyyy-MM-dd') };
    case 'week':
      return { from: format(startOfWeek(now, { weekStartsOn: 6 }), 'yyyy-MM-dd'), to: format(endOfWeek(now, { weekStartsOn: 6 }), 'yyyy-MM-dd') };
    case 'month':
      return { from: format(startOfMonth(now), 'yyyy-MM-dd'), to: format(endOfMonth(now), 'yyyy-MM-dd') };
    case 'last_month': {
      const last = subMonths(now, 1);
      return { from: format(startOfMonth(last), 'yyyy-MM-dd'), to: format(endOfMonth(last), 'yyyy-MM-dd') };
    }
    default:
      return { from: format(startOfMonth(now), 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') };
  }
}

const ReportDateFilter = ({ dateRange, onDateChange, search, onSearchChange, onExport, onExportPdf, exportLabel = 'Export CSV', hideSearch, exportLocked }: Props) => {
  const [active, setActive] = useState<Preset>('month');

  const handlePreset = (p: Preset) => {
    if (p === 'custom') {
      setActive('custom');
      return;
    }
    setActive(p);
    onDateChange(getPresetRange(p));
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap gap-1.5">
        {presets.map(p => (
          <Button
            key={p.key}
            size="sm"
            variant={active === p.key ? 'default' : 'outline'}
            onClick={() => handlePreset(p.key)}
            className="text-xs h-8"
          >
            {p.label}
          </Button>
        ))}
        {active === 'custom' && (
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <Input
              type="date"
              value={dateRange.from}
              onChange={e => onDateChange({ ...dateRange, from: e.target.value })}
              className="h-8 text-xs min-w-0 flex-1 sm:w-[130px] sm:flex-none"
            />
            <span className="text-muted-foreground text-xs">to</span>
            <Input
              type="date"
              value={dateRange.to}
              onChange={e => onDateChange({ ...dateRange, to: e.target.value })}
              className="h-8 text-xs min-w-0 flex-1 sm:w-[130px] sm:flex-none"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!hideSearch && (
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search..."
              value={search}
              onChange={e => onSearchChange(e.target.value)}
              className="h-8 text-xs pl-8 w-full sm:w-[180px]"
            />
          </div>
        )}
        <Button size="sm" variant="outline" onClick={onExport} disabled={exportLocked} title={exportLocked ? 'You need the "Download customer data" permission' : undefined} className="h-8 text-xs gap-1.5">
          <Download className="h-3.5 w-3.5" />
          {exportLabel}
        </Button>
        {onExportPdf && (
          <Button size="sm" variant="outline" onClick={onExportPdf} disabled={exportLocked} title={exportLocked ? 'You need the "Download customer data" permission' : undefined} className="h-8 text-xs gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Export PDF
          </Button>
        )}
      </div>
    </div>
  );
};

export default ReportDateFilter;
export { getPresetRange };
