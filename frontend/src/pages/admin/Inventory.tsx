import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  Search,
  Package,
  AlertTriangle,
  Plus,
  Minus,
  History,
  Loader2,
  ArrowUpCircle,
  ArrowDownCircle,
  RefreshCw,
  Bell,
  BarChart3,
  Palette,
} from 'lucide-react';
import { format } from '@/lib/bdDate';
import InventoryAnalytics from '@/components/admin/InventoryAnalytics';

const LOW_STOCK_THRESHOLD = 5;
const CRITICAL_STOCK_THRESHOLD = 2;

interface ProductVariant {
  id: string;
  product_id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  products: {
    id: string;
    name_en: string;
    sku: string | null;
    is_active: boolean;
  };
  sizes: {
    id: string;
    name: string;
  } | null;
  colors: {
    id: string;
    name: string;
    hex_code: string;
  } | null;
}

interface StockAdjustment {
  id: string;
  product_id: string;
  product_size_id: string;
  size: string;
  previous_stock: number;
  new_stock: number;
  adjustment: number;
  reason: string;
  notes: string | null;
  adjusted_by: string | null;
  created_at: string;
}

const ADJUSTMENT_REASONS = [
  { value: 'restock', label: 'Restock / New Inventory' },
  { value: 'correction', label: 'Stock Correction' },
  { value: 'damaged', label: 'Damaged / Defective' },
  { value: 'returned', label: 'Customer Return' },
  { value: 'lost', label: 'Lost / Missing' },
  { value: 'other', label: 'Other' },
];

const Inventory = () => {
  const [search, setSearch] = useState('');
  // ?filter=low|out opens the list already filtered (dashboard Stock card).
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>(() => {
    const f = new URLSearchParams(window.location.search).get('filter');
    return f === 'low' || f === 'out' ? f : 'all';
  });
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [adjustmentType, setAdjustmentType] = useState<'add' | 'subtract' | 'set'>('add');
  const [adjustmentValue, setAdjustmentValue] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustmentNotes, setAdjustmentNotes] = useState('');
  const [isSendingAlert, setIsSendingAlert] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Fetch all product variants with product, size, and color info
  const { data: productVariants, isLoading } = useQuery({
    queryKey: ['admin-inventory-variants'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(`
          id,
          product_id,
          size_id,
          color_id,
          stock,
          products!inner (
            id,
            name_en,
            sku,
            is_active
          ),
          sizes (
            id,
            name
          ),
          colors (
            id,
            name,
            hex_code
          )
        `)
        .eq('products.is_active', true)
        .order('stock', { ascending: true });

      if (error) throw error;
      return data as ProductVariant[];
    },
  });

  // Units still on the shelf but promised to orders the courier has not picked up yet (stock = what can still be sold).
  const { data: heldByVariant } = useQuery({
    queryKey: ['admin-stock-held'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_stock_held' as never);
      if (error) throw error;
      return new Map(((data ?? []) as unknown as { variant_id: string; held: number }[]).map((r) => [r.variant_id, r.held]));
    },
  });
  const heldOf = (variantId?: string) => (variantId && heldByVariant?.get(variantId)) || 0;

  // Fetch stock adjustment history
  const { data: adjustmentHistory, isLoading: historyLoading } = useQuery({
    queryKey: ['stock-adjustment-history', selectedVariant?.id],
    queryFn: async () => {
      if (!selectedVariant) return [];
      const { data, error } = await supabase
        .from('stock_adjustments')
        .select('id, size, previous_stock, new_stock, adjustment, reason, notes, created_at')
        .eq('product_size_id', selectedVariant.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      return data as StockAdjustment[];
    },
    enabled: !!selectedVariant && historyModalOpen,
  });

  // Fetch recent adjustments for activity feed
  const { data: recentAdjustments } = useQuery({
    queryKey: ['recent-stock-adjustments'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_adjustments')
        .select('id, size, previous_stock, new_stock, adjustment, reason, notes, created_at')
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      return data as StockAdjustment[];
    },
  });

  // Stock adjustment mutation
  const adjustStockMutation = useMutation({
    mutationFn: async () => {
      if (!selectedVariant || !adjustmentValue || !adjustmentReason) {
        throw new Error('Missing required fields');
      }

      const value = parseInt(adjustmentValue);
      if (isNaN(value) || value <= 0) {
        throw new Error('Invalid adjustment value');
      }

      let newStock: number;
      let adjustment: number;

      switch (adjustmentType) {
        case 'add':
          newStock = selectedVariant.stock + value;
          adjustment = value;
          break;
        case 'subtract':
          newStock = Math.max(0, selectedVariant.stock - value);
          adjustment = -Math.min(value, selectedVariant.stock);
          break;
        case 'set':
          // Staff count what is on the shelf; units waiting for courier pickup are part of that count.
          newStock = Math.max(0, value - heldOf(selectedVariant.id));
          adjustment = newStock - selectedVariant.stock;
          break;
        default:
          throw new Error('Invalid adjustment type');
      }

      // Update stock in product_variants
      const { error: updateError } = await supabase
        .from('product_variants')
        .update({ stock: newStock })
        .eq('id', selectedVariant.id);

      if (updateError) throw updateError;

      // Build size/color label for adjustment log
      const sizeLabel = selectedVariant.sizes?.name || 'No Size';
      const colorLabel = selectedVariant.colors?.name || '';
      const variantLabel = colorLabel ? `${sizeLabel} / ${colorLabel}` : sizeLabel;

      // Log adjustment
      const { error: logError } = await supabase
        .from('stock_adjustments')
        .insert({
          variant_id: selectedVariant.id,
          product_id: selectedVariant.product_id,
          product_size_id: selectedVariant.id,
          size: variantLabel,
          previous_stock: selectedVariant.stock,
          new_stock: newStock,
          adjustment,
          reason: adjustmentReason,
          notes: adjustmentNotes || null,
          adjusted_by: user?.id || null,
        } as any);

      if (logError) throw logError;

      return { newStock, adjustment };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-inventory-variants'] });
      queryClient.invalidateQueries({ queryKey: ['recent-stock-adjustments'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stock-held'] });
      queryClient.invalidateQueries({ queryKey: ['admin-low-stock'] });
      toast({
        title: 'Stock updated',
        description: `Stock ${data.adjustment >= 0 ? 'increased' : 'decreased'} by ${Math.abs(data.adjustment)} units`,
      });
      closeAdjustModal();
    },
    onError: (error) => {
      toast({
        title: 'Error updating stock',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const openAdjustModal = (variant: ProductVariant, type: 'add' | 'subtract' | 'set') => {
    setSelectedVariant(variant);
    setAdjustmentType(type);
    setAdjustmentValue('');
    setAdjustmentReason('');
    setAdjustmentNotes('');
    setAdjustModalOpen(true);
  };

  const closeAdjustModal = () => {
    setAdjustModalOpen(false);
    setSelectedVariant(null);
    setAdjustmentValue('');
    setAdjustmentReason('');
    setAdjustmentNotes('');
  };

  const openHistoryModal = (variant: ProductVariant) => {
    setSelectedVariant(variant);
    setHistoryModalOpen(true);
  };

  const filteredProducts = productVariants?.filter((pv) => {
    const matchesSearch =
      pv.products.name_en.toLowerCase().includes(search.toLowerCase()) ||
      (pv.products.sku && pv.products.sku.toLowerCase().includes(search.toLowerCase())) ||
      (pv.sizes?.name && pv.sizes.name.toLowerCase().includes(search.toLowerCase())) ||
      (pv.colors?.name && pv.colors.name.toLowerCase().includes(search.toLowerCase()));

    const matchesFilter =
      stockFilter === 'all' ||
      (stockFilter === 'low' && pv.stock <= LOW_STOCK_THRESHOLD && pv.stock > 0) ||
      (stockFilter === 'out' && pv.stock === 0);

    return matchesSearch && matchesFilter;
  });

  const stockStats = {
    total: productVariants?.length || 0,
    outOfStock: productVariants?.filter((pv) => pv.stock === 0).length || 0,
    lowStock: productVariants?.filter((pv) => pv.stock > 0 && pv.stock <= LOW_STOCK_THRESHOLD).length || 0,
    critical: productVariants?.filter((pv) => pv.stock > 0 && pv.stock <= CRITICAL_STOCK_THRESHOLD).length || 0,
  };

  const getStockBadge = (stock: number) => {
    if (stock === 0) {
      return <Badge variant="destructive">Out of Stock</Badge>;
    }
    if (stock <= CRITICAL_STOCK_THRESHOLD) {
      return <Badge variant="destructive" className="bg-orange-500">Critical ({stock})</Badge>;
    }
    if (stock <= LOW_STOCK_THRESHOLD) {
      return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Low ({stock})</Badge>;
    }
    return <Badge variant="secondary" className="bg-green-100 text-green-800">{stock} in stock</Badge>;
  };

  const handleSendLowStockAlert = async () => {
    setIsSendingAlert(true);
    try {
      const { data, error } = await supabase.functions.invoke('low-stock-notification', {
        body: {},
      });

      if (error) throw error;

      if (data?.success) {
        toast({
          title: 'Low stock alert sent',
          description: `Found ${data.criticalCount} critical and ${data.lowStockCount} low stock items`,
        });
      } else {
        toast({
          title: 'Alert check completed',
          description: data?.message || 'No alerts to send',
        });
      }
    } catch (error) {
      toast({
        title: 'Error sending alert',
        description: error instanceof Error ? error.message : 'Check Settings > Inventory Alerts for configuration',
        variant: 'destructive',
      });
    } finally {
      setIsSendingAlert(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Inventory Management</h2>
            <p className="text-muted-foreground">
              Manage stock levels and track inventory changes
            </p>
          </div>
          <Button
            variant="outline"
            onClick={handleSendLowStockAlert}
            disabled={isSendingAlert || (stockStats.lowStock === 0 && stockStats.critical === 0)}
            className="w-full sm:w-auto"
          >
            {isSendingAlert ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Bell className="mr-2 h-4 w-4" />
            )}
            Send Stock Alert
          </Button>
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total SKUs</CardTitle>
              <Package className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stockStats.total}</div>
            </CardContent>
          </Card>
          <Card className="border-red-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Out of Stock</CardTitle>
              <AlertTriangle className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-destructive">{stockStats.outOfStock}</div>
            </CardContent>
          </Card>
          <Card className="border-yellow-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Low Stock</CardTitle>
              <AlertTriangle className="h-4 w-4 text-yellow-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-yellow-600">{stockStats.lowStock}</div>
            </CardContent>
          </Card>
          <Card className="border-orange-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Critical</CardTitle>
              <AlertTriangle className="h-4 w-4 text-orange-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">{stockStats.critical}</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="inventory" className="space-y-4">
          <TabsList>
            <TabsTrigger value="inventory">Inventory</TabsTrigger>
            <TabsTrigger value="analytics" className="flex items-center gap-1">
              <BarChart3 className="h-4 w-4" />
              Analytics
            </TabsTrigger>
            <TabsTrigger value="activity">Recent Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="inventory" className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search products..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={stockFilter} onValueChange={(v) => setStockFilter(v as typeof stockFilter)}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Stock Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Stock</SelectItem>
                  <SelectItem value="low">Low Stock</SelectItem>
                  <SelectItem value="out">Out of Stock</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Inventory Table */}
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="hidden sm:table-cell">SKU</TableHead>
                    <TableHead>Variant</TableHead>
                    <TableHead>Stock Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : filteredProducts?.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        No products found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredProducts?.map((pv) => (
                      <TableRow key={pv.id}>
                        <TableCell className="font-medium">
                          {pv.products.name_en}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-muted-foreground">
                          {pv.products.sku || '-'}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {pv.sizes && (
                              <Badge variant="outline">{pv.sizes.name}</Badge>
                            )}
                            {pv.colors && (
                              <div className="flex items-center gap-1">
                                <span 
                                  className="w-4 h-4 rounded-full border border-border" 
                                  style={{ backgroundColor: pv.colors.hex_code }}
                                />
                                <span className="text-xs text-muted-foreground">{pv.colors.name}</span>
                              </div>
                            )}
                            {!pv.sizes && !pv.colors && (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {getStockBadge(pv.stock)}
                          {heldOf(pv.id) > 0 && (
                            <div className="mt-1 text-[11px] leading-tight text-muted-foreground">
                              অর্ডারে আটকে {heldOf(pv.id)} · গুদামে {pv.stock + heldOf(pv.id)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openAdjustModal(pv, 'add')}
                              title="Add Stock"
                            >
                              <Plus className="h-4 w-4 text-green-600" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openAdjustModal(pv, 'subtract')}
                              title="Subtract Stock"
                              disabled={pv.stock === 0}
                            >
                              <Minus className="h-4 w-4 text-red-600" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openAdjustModal(pv, 'set')}
                              title="Set Stock"
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openHistoryModal(pv)}
                              title="View History"
                            >
                              <History className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <InventoryAnalytics />
          </TabsContent>

          <TabsContent value="activity" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Recent Stock Adjustments</CardTitle>
              </CardHeader>
              <CardContent>
                {recentAdjustments?.length === 0 ? (
                  <p className="text-muted-foreground text-center py-4">No recent adjustments</p>
                ) : (
                  <div className="space-y-4">
                    {recentAdjustments?.map((adj) => (
                      <div key={adj.id} className="flex items-start gap-4 p-3 border rounded-lg">
                        <div className={`p-2 rounded-full ${adj.adjustment >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                          {adj.adjustment >= 0 ? (
                            <ArrowUpCircle className="h-5 w-5 text-green-600" />
                          ) : (
                            <ArrowDownCircle className="h-5 w-5 text-red-600" />
                          )}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">Size {adj.size}</span>
                            <Badge variant="outline">{adj.reason}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {adj.previous_stock} → {adj.new_stock} ({adj.adjustment >= 0 ? '+' : ''}{adj.adjustment})
                          </p>
                          {adj.notes && (
                            <p className="text-sm text-muted-foreground mt-1">{adj.notes}</p>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {format(new Date(adj.created_at), 'MMM dd, HH:mm')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Adjust Stock Modal */}
      <Dialog open={adjustModalOpen} onOpenChange={setAdjustModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {adjustmentType === 'add' && 'Add Stock'}
              {adjustmentType === 'subtract' && 'Subtract Stock'}
              {adjustmentType === 'set' && 'Set Stock Level'}
            </DialogTitle>
          </DialogHeader>
          {selectedVariant && (
            <div className="space-y-4">
              <div className="p-3 bg-muted rounded-lg">
                <div className="font-medium">{selectedVariant.products.name_en}</div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  {selectedVariant.sizes && <span>Size: {selectedVariant.sizes.name}</span>}
                  {selectedVariant.colors && (
                    <div className="flex items-center gap-1">
                      <span 
                        className="w-3 h-3 rounded-full border border-border" 
                        style={{ backgroundColor: selectedVariant.colors.hex_code }}
                      />
                      <span>{selectedVariant.colors.name}</span>
                    </div>
                  )}
                  <span>• Current Stock: {selectedVariant.stock}</span>
                  {heldOf(selectedVariant.id) > 0 && <span>• অর্ডারে আটকে (পিকআপ হয়নি): {heldOf(selectedVariant.id)}</span>}
                </div>
              </div>

              <div className="space-y-2">
                <Label>
                  {adjustmentType === 'set' ? (heldOf(selectedVariant.id) > 0 ? 'গুদামে আসলে কয়টা আছে (গুনে লিখুন)' : 'New Stock Level') : 'Quantity'}
                </Label>
                <Input
                  type="number"
                  min="1"
                  value={adjustmentValue}
                  onChange={(e) => setAdjustmentValue(e.target.value)}
                  placeholder={adjustmentType === 'set' ? 'Enter new stock level' : 'Enter quantity'}
                />
                {adjustmentValue && adjustmentType === 'set' && heldOf(selectedVariant.id) > 0 && (
                  <p className="text-sm text-muted-foreground">
                    বিক্রির জন্য থাকবে: <span className="font-medium">{Math.max(0, parseInt(adjustmentValue || '0') - heldOf(selectedVariant.id))}</span>
                    {' '}(পিকআপের অপেক্ষায় থাকা {heldOf(selectedVariant.id)}টি বাদে)
                  </p>
                )}
                {adjustmentValue && adjustmentType !== 'set' && selectedVariant && (
                  <p className="text-sm text-muted-foreground">
                    New stock will be:{' '}
                    <span className="font-medium">
                      {adjustmentType === 'add'
                        ? selectedVariant.stock + parseInt(adjustmentValue || '0')
                        : Math.max(0, selectedVariant.stock - parseInt(adjustmentValue || '0'))}
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Reason</Label>
                <Select value={adjustmentReason} onValueChange={setAdjustmentReason}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {ADJUSTMENT_REASONS.map((reason) => (
                      <SelectItem key={reason.value} value={reason.value}>
                        {reason.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Textarea
                  value={adjustmentNotes}
                  onChange={(e) => setAdjustmentNotes(e.target.value)}
                  placeholder="Add any additional notes..."
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeAdjustModal}>
              Cancel
            </Button>
            <Button
              onClick={() => adjustStockMutation.mutate()}
              disabled={!adjustmentValue || !adjustmentReason || adjustStockMutation.isPending}
            >
              {adjustStockMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* History Modal */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Stock Adjustment History</DialogTitle>
          </DialogHeader>
          {selectedVariant && (
            <div className="space-y-4">
              <div className="p-3 bg-muted rounded-lg">
                <div className="font-medium">{selectedVariant.products.name_en}</div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  {selectedVariant.sizes && <span>Size: {selectedVariant.sizes.name}</span>}
                  {selectedVariant.colors && (
                    <div className="flex items-center gap-1">
                      <span 
                        className="w-3 h-3 rounded-full border border-border" 
                        style={{ backgroundColor: selectedVariant.colors.hex_code }}
                      />
                      <span>{selectedVariant.colors.name}</span>
                    </div>
                  )}
                  <span>• Current Stock: {selectedVariant.stock}</span>
                </div>
              </div>

              {historyLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : adjustmentHistory?.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">
                  No adjustment history found
                </p>
              ) : (
                <div className="max-h-96 overflow-y-auto space-y-3">
                  {adjustmentHistory?.map((adj) => (
                    <div key={adj.id} className="flex items-start gap-3 p-3 border rounded-lg">
                      <div className={`p-1.5 rounded-full ${adj.adjustment >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                        {adj.adjustment >= 0 ? (
                          <ArrowUpCircle className="h-4 w-4 text-green-600" />
                        ) : (
                          <ArrowDownCircle className="h-4 w-4 text-red-600" />
                        )}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`font-medium ${adj.adjustment >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {adj.adjustment >= 0 ? '+' : ''}{adj.adjustment}
                          </span>
                          <Badge variant="outline" className="text-xs">{adj.reason}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {adj.previous_stock} → {adj.new_stock}
                        </p>
                        {adj.notes && (
                          <p className="text-sm text-muted-foreground mt-1">{adj.notes}</p>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {format(new Date(adj.created_at), 'MMM dd, yyyy HH:mm')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default Inventory;