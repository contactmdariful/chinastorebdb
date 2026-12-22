import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { SALE_STATUSES } from '@/lib/orderLifecycle';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { Loader2, TrendingUp, TrendingDown, Package, BarChart3, Zap, AlertCircle } from 'lucide-react';
import { format, subDays, differenceInDays } from '@/lib/bdDate';

interface ProductAnalytics {
  product_id: string;
  product_name: string;
  sku: string | null;
  total_stock: number;
  total_sold: number;
  revenue: number;
  avg_daily_sales: number;
  days_of_stock: number;
  turnover_rate: number;
  velocity_category: 'fast' | 'medium' | 'slow' | 'stagnant';
}

interface SizeAnalytics {
  size: string;
  total_stock: number;
  total_sold: number;
  avg_daily_sales: number;
}

const InventoryAnalytics = () => {
  const [timeRange, setTimeRange] = useState<'7' | '30' | '90'>('30');
  const daysBack = parseInt(timeRange);
  const startDate = subDays(new Date(), daysBack);

  // Fetch order items for sales data
  const { data: salesData, isLoading: salesLoading } = useQuery({
    queryKey: ['inventory-sales-analytics', timeRange],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('order_items')
        .select(`
          product_id,
          product_name,
          product_price,
          quantity,
          size,
          created_at,
          orders!inner (
            status,
            created_at
          )
        `)
        .gte('created_at', startDate.toISOString())
        .in('orders.status', SALE_STATUSES);

      if (error) throw error;
      return data;
    },
  });

  // Fetch current stock levels
  const { data: stockData, isLoading: stockLoading } = useQuery({
    queryKey: ['inventory-stock-analytics'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(`
          id,
          product_id,
          stock,
          size:sizes(name),
          color:colors(name),
          products!inner (
            id,
            name_en,
            sku,
            is_active
          )
        `)
        .eq('products.is_active', true);

      if (error) throw error;
      return data;
    },
  });

  // Calculate product-level analytics
  const productAnalytics: ProductAnalytics[] = (() => {
    if (!salesData || !stockData) return [];

    const productMap = new Map<string, {
      product_id: string;
      product_name: string;
      sku: string | null;
      total_stock: number;
      total_sold: number;
      revenue: number;
    }>();

    // Aggregate stock by product
    stockData.forEach((item: any) => {
      const existing = productMap.get(item.product_id);
      if (existing) {
        existing.total_stock += item.stock;
      } else {
        productMap.set(item.product_id, {
          product_id: item.product_id,
          product_name: item.products.name_en,
          sku: item.products.sku,
          total_stock: item.stock,
          total_sold: 0,
          revenue: 0,
        });
      }
    });

    // Aggregate sales by product
    salesData.forEach((item) => {
      const existing = productMap.get(item.product_id);
      if (existing) {
        existing.total_sold += item.quantity;
        existing.revenue += item.product_price * item.quantity;
      }
    });

    // Calculate metrics
    return Array.from(productMap.values())
      .map((product) => {
        const avgDailySales = product.total_sold / daysBack;
        const daysOfStock = avgDailySales > 0 ? product.total_stock / avgDailySales : Infinity;
        const turnoverRate = product.total_stock > 0 
          ? (product.total_sold / (product.total_stock + product.total_sold)) * 100 
          : 0;

        let velocityCategory: 'fast' | 'medium' | 'slow' | 'stagnant';
        if (avgDailySales >= 1) {
          velocityCategory = 'fast';
        } else if (avgDailySales >= 0.3) {
          velocityCategory = 'medium';
        } else if (avgDailySales > 0) {
          velocityCategory = 'slow';
        } else {
          velocityCategory = 'stagnant';
        }

        return {
          ...product,
          avg_daily_sales: avgDailySales,
          days_of_stock: daysOfStock,
          turnover_rate: turnoverRate,
          velocity_category: velocityCategory,
        };
      })
      .sort((a, b) => b.total_sold - a.total_sold);
  })();

  // Calculate size-level analytics (from order_items size field)
  const sizeAnalytics: SizeAnalytics[] = (() => {
    if (!salesData || !stockData) return [];

    const sizeMap = new Map<string, SizeAnalytics>();

    // Aggregate stock by variant size name
    stockData.forEach((item: any) => {
      const sizeName = item.size?.name || 'Default';
      const existing = sizeMap.get(sizeName);
      if (existing) {
        existing.total_stock += item.stock;
      } else {
        sizeMap.set(sizeName, {
          size: sizeName,
          total_stock: item.stock,
          total_sold: 0,
          avg_daily_sales: 0,
        });
      }
    });

    // Aggregate sales by size
    salesData.forEach((item: any) => {
      const sizeName = item.size || 'Default';
      const existing = sizeMap.get(sizeName);
      if (existing) {
        existing.total_sold += item.quantity;
      }
    });

    // Calculate avg daily sales
    return Array.from(sizeMap.values())
      .map((size) => ({
        ...size,
        avg_daily_sales: size.total_sold / daysBack,
      }))
      .sort((a, b) => b.total_sold - a.total_sold);
  })();

  // Summary stats
  const summaryStats = (() => {
    if (!productAnalytics.length) return null;

    const totalStock = productAnalytics.reduce((sum, p) => sum + p.total_stock, 0);
    const totalSold = productAnalytics.reduce((sum, p) => sum + p.total_sold, 0);
    const totalRevenue = productAnalytics.reduce((sum, p) => sum + p.revenue, 0);
    const avgTurnover = productAnalytics.reduce((sum, p) => sum + p.turnover_rate, 0) / productAnalytics.length;
    
    const fastMovers = productAnalytics.filter(p => p.velocity_category === 'fast').length;
    const stagnant = productAnalytics.filter(p => p.velocity_category === 'stagnant').length;
    const lowStockFastMovers = productAnalytics.filter(
      p => p.velocity_category === 'fast' && p.days_of_stock < 7
    ).length;

    return {
      totalStock,
      totalSold,
      totalRevenue,
      avgTurnover,
      fastMovers,
      stagnant,
      lowStockFastMovers,
      avgDailySales: totalSold / daysBack,
    };
  })();

  const getVelocityBadge = (category: string) => {
    switch (category) {
      case 'fast':
        return <Badge className="bg-green-100 text-green-800">Fast</Badge>;
      case 'medium':
        return <Badge className="bg-blue-100 text-blue-800">Medium</Badge>;
      case 'slow':
        return <Badge className="bg-yellow-100 text-yellow-800">Slow</Badge>;
      case 'stagnant':
        return <Badge className="bg-gray-100 text-gray-800">Stagnant</Badge>;
      default:
        return null;
    }
  };

  const getDaysOfStockIndicator = (days: number, velocity: string) => {
    if (velocity === 'stagnant') return '-';
    if (days === Infinity) return '∞';
    if (days < 7) return <span className="text-red-600 font-medium">{Math.round(days)}d ⚠️</span>;
    if (days < 14) return <span className="text-yellow-600 font-medium">{Math.round(days)}d</span>;
    return <span className="text-green-600">{Math.round(days)}d</span>;
  };

  const isLoading = salesLoading || stockLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Time Range Selector */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Inventory Analytics</h3>
          <p className="text-sm text-muted-foreground">
            Stock turnover and sales velocity metrics
          </p>
        </div>
        <Select value={timeRange} onValueChange={(v) => setTimeRange(v as typeof timeRange)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Summary Cards */}
      {summaryStats && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Units Sold</CardTitle>
              <TrendingUp className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summaryStats.totalSold}</div>
              <p className="text-xs text-muted-foreground">
                ~{summaryStats.avgDailySales.toFixed(1)}/day avg
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Turnover</CardTitle>
              <BarChart3 className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summaryStats.avgTurnover.toFixed(1)}%</div>
              <p className="text-xs text-muted-foreground">
                Stock sold in {timeRange} days
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Fast Movers</CardTitle>
              <Zap className="h-4 w-4 text-yellow-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">{summaryStats.fastMovers}</div>
              <p className="text-xs text-muted-foreground">
                1+ units/day velocity
              </p>
            </CardContent>
          </Card>

          <Card className={summaryStats.lowStockFastMovers > 0 ? 'border-red-200' : ''}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Restock Alert</CardTitle>
              <AlertCircle className={`h-4 w-4 ${summaryStats.lowStockFastMovers > 0 ? 'text-red-600' : 'text-muted-foreground'}`} />
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${summaryStats.lowStockFastMovers > 0 ? 'text-red-600' : ''}`}>
                {summaryStats.lowStockFastMovers}
              </div>
              <p className="text-xs text-muted-foreground">
                Fast movers low on stock
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Size Distribution */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sales by Size</CardTitle>
          <CardDescription>Performance breakdown by age/size category</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {sizeAnalytics.map((size) => {
              const maxSold = Math.max(...sizeAnalytics.map(s => s.total_sold), 1);
              const percentage = (size.total_sold / maxSold) * 100;
              
              return (
                <div key={size.size} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{size.size} yrs</span>
                    <div className="flex items-center gap-4 text-muted-foreground">
                      <span>{size.total_sold} sold</span>
                      <span>{size.total_stock} in stock</span>
                      <span>{size.avg_daily_sales.toFixed(2)}/day</span>
                    </div>
                  </div>
                  <Progress value={percentage} className="h-2" />
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Product Performance Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Product Performance</CardTitle>
          <CardDescription>
            Sorted by units sold • Showing top performers and items needing attention
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-center">Sold</TableHead>
                  <TableHead className="text-center">Stock</TableHead>
                  <TableHead className="text-center">Daily Rate</TableHead>
                  <TableHead className="text-center">Days Left</TableHead>
                  <TableHead className="text-center">Turnover</TableHead>
                  <TableHead className="text-center">Velocity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {productAnalytics.slice(0, 20).map((product) => (
                  <TableRow 
                    key={product.product_id}
                    className={
                      product.velocity_category === 'fast' && product.days_of_stock < 7
                        ? 'bg-red-50'
                        : ''
                    }
                  >
                    <TableCell>
                      <div>
                        <div className="font-medium">{product.product_name}</div>
                        {product.sku && (
                          <div className="text-xs text-muted-foreground">{product.sku}</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center font-medium">
                      {product.total_sold}
                    </TableCell>
                    <TableCell className="text-center">
                      {product.total_stock}
                    </TableCell>
                    <TableCell className="text-center">
                      {product.avg_daily_sales.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-center">
                      {getDaysOfStockIndicator(product.days_of_stock, product.velocity_category)}
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Progress 
                          value={Math.min(product.turnover_rate, 100)} 
                          className="w-16 h-2"
                        />
                        <span className="text-xs text-muted-foreground w-10">
                          {product.turnover_rate.toFixed(0)}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      {getVelocityBadge(product.velocity_category)}
                    </TableCell>
                  </TableRow>
                ))}
                {productAnalytics.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No sales data available for this period
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {productAnalytics.length > 20 && (
            <p className="text-sm text-muted-foreground mt-2 text-center">
              Showing top 20 of {productAnalytics.length} products
            </p>
          )}
        </CardContent>
      </Card>

      {/* Stagnant Products Alert */}
      {summaryStats && summaryStats.stagnant > 0 && (
        <Card className="border-yellow-200">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-yellow-600" />
              Stagnant Inventory
            </CardTitle>
            <CardDescription>
              Products with no sales in the last {timeRange} days
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {productAnalytics
                .filter(p => p.velocity_category === 'stagnant' && p.total_stock > 0)
                .slice(0, 10)
                .map((product) => (
                  <Badge key={product.product_id} variant="outline" className="py-1">
                    {product.product_name} ({product.total_stock})
                  </Badge>
                ))}
              {productAnalytics.filter(p => p.velocity_category === 'stagnant' && p.total_stock > 0).length > 10 && (
                <Badge variant="secondary">
                  +{productAnalytics.filter(p => p.velocity_category === 'stagnant' && p.total_stock > 0).length - 10} more
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default InventoryAnalytics;
