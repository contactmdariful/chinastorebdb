import { useStockReport } from '@/hooks/useReports';
import { exportToPdf } from '@/lib/exportPdf';
import { exportToCsv } from '@/lib/exportCsv';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, Search, AlertTriangle } from 'lucide-react';
import { useState } from 'react';

const StockReportTab = () => {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useStockReport();

  const filtered = (data ?? []).filter((p: any) =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase())
  );

  const handleExport = () => {
    exportToCsv('stock-report', filtered.map((p: any) => ({
      name: p.name,
      sku: p.sku,
      price: p.price,
      cost_price: p.cost_price,
      total_stock: p.totalStock,
      sizes: p.sizes,
      status: p.lowStock ? 'Low Stock' : 'OK',
    })), [
      { key: 'name', label: 'Product' },
      { key: 'sku', label: 'SKU' },
      { key: 'price', label: 'Price' },
      { key: 'cost_price', label: 'Cost Price' },
      { key: 'total_stock', label: 'Total Stock' },
      { key: 'sizes', label: 'Size:Stock' },
      { key: 'status', label: 'Status' },
    ]);
  };

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-60 w-full" /></div>;

  const lowStockCount = filtered.filter((p: any) => p.lowStock).length;

  return (
    <div className="space-y-4 report-print-area">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">Total Products: <strong className="text-foreground">{filtered.length}</strong></span>
          {lowStockCount > 0 && (
            <Badge variant="destructive" className="gap-1 text-xs">
              <AlertTriangle className="h-3 w-3" /> {lowStockCount} Low Stock
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input placeholder="Search product..." value={search} onChange={e => setSearch(e.target.value)} className="h-8 text-xs pl-8 w-[180px]" />
          </div>
          <Button size="sm" variant="outline" onClick={handleExport} className="h-8 text-xs gap-1.5">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportToPdf('Stock Report')} className="h-8 text-xs gap-1.5">
            <Download className="h-3.5 w-3.5" /> Export PDF
          </Button>
        </div>
      </div>

      <div className="rounded-md border overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              <TableHead>Sizes</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No products found</TableCell></TableRow>
            ) : filtered.map((p: any) => (
              <TableRow key={p.id}>
                <TableCell className="text-xs font-medium max-w-[200px] truncate">{p.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{p.sku}</TableCell>
                <TableCell className="text-xs text-right">৳{p.price.toLocaleString()}</TableCell>
                <TableCell className="text-xs text-right">৳{p.cost_price.toLocaleString()}</TableCell>
                <TableCell className="text-xs text-right font-medium">{p.totalStock}</TableCell>
                <TableCell className="text-xs text-muted-foreground max-w-[150px] truncate">{p.sizes || '-'}</TableCell>
                <TableCell>
                  {p.lowStock ? (
                    <Badge variant="destructive" className="text-[10px]">Low</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px] bg-green-100 text-green-800">OK</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default StockReportTab;
