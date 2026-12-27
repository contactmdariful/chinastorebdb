import { useMemo, useState } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { Link, useNavigate } from 'react-router-dom';
import { PRODUCT_NEW_PATH, adminProductDetailQuery, productEditPath } from '@/lib/adminProductDetail';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/activityLogger';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Plus, Search, Edit, Trash2, Star, StarOff, Loader2, Download, Eye, EyeOff, Tags, Percent } from 'lucide-react';
import ProductCardView from '@/components/admin/ProductCardView';
import { ProductWithDetails } from '@/types/database';
import { useIsMobile } from '@/hooks/use-mobile';
import { useListParams } from '@/hooks/useListParams';
import ViewTabs from '@/components/admin/list/ViewTabs';
import FilterChips, { type FilterChip } from '@/components/admin/list/FilterChips';
import BulkBar from '@/components/admin/list/BulkBar';
import Paginator, { pageRows } from '@/components/admin/list/Paginator';
import ConfirmDialog from '@/components/admin/list/ConfirmDialog';
import { downloadCsv } from '@/lib/csv';
import ProductImportDialog from '@/components/admin/ProductImportDialog';
import { productStock, matchesProductView, sortProducts, PRODUCT_VIEWS, type ProductRow } from '@/lib/productList';

type Named = { id: string; name: string };

const Products = () => {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [f, setF] = useListParams({ view: 'all', q: '', category: '', brand: '', sort: 'newest', page: '1', size: '25' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const [priceDialog, setPriceDialog] = useState(false);
  const [pricePercent, setPricePercent] = useState('');

  const { data: products, isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select(`
          id, name_en, slug, price, compare_price, sku, is_active, is_featured, created_at, brand_id,
          product_images (*),
          product_variants (id, stock),
          product_categories (category_id)
        `)
        .order('sort_order', { referencedTable: 'product_images', ascending: true })
        .limit(1, { referencedTable: 'product_images' })
        .order('created_at', { ascending: false });
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return data.map((product: any) => ({
        ...product,
        images: product.product_images || [],
        variants: product.product_variants || [],
        category_ids: (product.product_categories || []).map((pc: { category_id: string }) => pc.category_id),
      })) as (ProductWithDetails & ProductRow)[];
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-product-list-categories'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('categories').select('id, name_en').order('name_en');
      if (error) throw error;
      return (data || []).map((c) => ({ id: c.id as string, name: c.name_en as string })) as Named[];
    },
  });
  const { data: brands = [] } = useQuery({
    queryKey: ['admin-product-list-brands'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('brands').select('id, name').order('name');
      if (error) throw error;
      return (data || []) as Named[];
    },
  });
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const brandName = useMemo(() => new Map(brands.map((b) => [b.id, b.name])), [brands]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-products'] });
    queryClient.invalidateQueries({ queryKey: ['admin-product-detail'], refetchType: 'none' });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['product'] });
    queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
  };

  const toggleFeaturedMutation = useMutation({
    mutationFn: async ({ id, is_featured }: { id: string; is_featured: boolean }) => {
      const { error } = await supabase.from('products').update({ is_featured }).eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_featured }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products'] });
      const previous = queryClient.getQueryData<ProductWithDetails[]>(['admin-products'])?.find(p => p.id === id)?.is_featured;
      queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_featured } : p));
      return { previous };
    },
    onSuccess: () => { refresh(); toast({ title: 'Product updated' }); },
    onError: (error, { id }, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_featured: context.previous as boolean } : p));
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase.from('products').update({ is_active }).eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_active }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products'] });
      const previous = queryClient.getQueryData<ProductWithDetails[]>(['admin-products'])?.find(p => p.id === id)?.is_active;
      queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_active } : p));
      return { previous };
    },
    onSuccess: () => { refresh(); toast({ title: 'Product updated' }); },
    onError: (error, { id }, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_active: context.previous as boolean } : p));
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  // Products are deleted for good (there is no product trash); a product that is in orders cannot be deleted.
  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const failed: string[] = [];
      for (const id of ids) {
        // Check first: deleting a product that is in orders fails, and its photos and variants must not go before that.
        const { count, error: countError } = await supabase.from('order_items').select('id', { count: 'exact', head: true }).eq('product_id', id);
        if (countError || (count ?? 0) > 0) { failed.push(id); continue; }
        await supabase.from('product_images').delete().eq('product_id', id);
        await supabase.from('product_variants').delete().eq('product_id', id);
        await supabase.from('product_categories').delete().eq('product_id', id);
        const { error } = await supabase.from('products').delete().eq('id', id);
        if (error) failed.push(id); else logActivity({ action: 'delete', entityType: 'product', entityId: id });
      }
      return { done: ids.length - failed.length, failed };
    },
    onSuccess: ({ done, failed }) => {
      refresh();
      setSelected(new Set(failed));
      toast(failed.length
        ? { title: `${done} deleted, ${failed.length} not deleted`, description: 'Products that are in orders cannot be deleted. Make them Inactive instead.', variant: 'destructive' }
        : { title: done === 1 ? 'Product deleted' : `${done} products deleted` });
    },
    onError: (error) => toast({ title: 'Error', description: error.message, variant: 'destructive' }),
  });

  const bulkUpdate = useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: { is_active?: boolean; is_featured?: boolean } }) => {
      const { error } = await supabase.from('products').update(patch).in('id', ids);
      if (error) throw error;
      ids.forEach((id) => logActivity({ action: 'update', entityType: 'product', entityId: id, details: patch }));
      return ids.length;
    },
    onSuccess: (n) => { refresh(); setSelected(new Set()); toast({ title: `${n} product${n === 1 ? '' : 's'} updated` }); },
    onError: (error) => toast({ title: 'Error', description: error.message, variant: 'destructive' }),
  });

  const bulkCategoryMutation = useMutation({
    mutationFn: async ({ ids, categoryId }: { ids: string[]; categoryId: string }) => {
      const have = new Set((products || []).filter((p) => p.category_ids.includes(categoryId)).map((p) => p.id));
      const rows = ids.filter((id) => !have.has(id)).map((id) => ({ product_id: id, category_id: categoryId }));
      if (rows.length) {
        const { error } = await supabase.from('product_categories').insert(rows);
        if (error) throw error;
      }
      return ids.length;
    },
    onSuccess: (n) => { refresh(); setSelected(new Set()); setCategoryDialog(false); setBulkCategory(''); toast({ title: `Category added to ${n} product${n === 1 ? '' : 's'}` }); },
    onError: (error) => toast({ title: 'Error', description: error.message, variant: 'destructive' }),
  });

  const bulkPriceMutation = useMutation({
    mutationFn: async ({ ids, percent }: { ids: string[]; percent: number }) => {
      const rows = (products || []).filter((p) => ids.includes(p.id));
      for (const p of rows) {
        const price = Math.max(0, Math.round(Number(p.price) * (1 + percent / 100)));
        const { error } = await supabase.from('products').update({ price }).eq('id', p.id);
        if (error) throw error;
        logActivity({ action: 'update', entityType: 'product', entityId: p.id, details: { price_from: p.price, price_to: price } });
      }
      return rows.length;
    },
    onSuccess: (n) => { refresh(); setSelected(new Set()); setPriceDialog(false); setPricePercent(''); toast({ title: `Price changed on ${n} product${n === 1 ? '' : 's'}` }); },
    onError: (error) => toast({ title: 'Error', description: error.message, variant: 'destructive' }),
  });

  const all = products || [];
  const q = f.q.trim().toLowerCase();
  const filtered = sortProducts(all.filter((p) =>
    matchesProductView(p, f.view)
    && (!q || p.name_en.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
    && (!f.category || p.category_ids.includes(f.category))
    && (!f.brand || p.brand_id === f.brand)), f.sort);
  const size = Number(f.size) || 25;
  const { rows: shown, page } = pageRows(filtered, Number(f.page) || 1, size);
  const counts = Object.fromEntries(PRODUCT_VIEWS.map((v) => [v.value, all.filter((p) => matchesProductView(p, v.value)).length]));

  const chips: FilterChip[] = [
    ...(f.q ? [{ key: 'q', label: `Search: ${f.q}`, onRemove: () => setF({ q: '' }) }] : []),
    ...(f.category ? [{ key: 'category', label: `Category: ${categoryName.get(f.category) ?? '…'}`, onRemove: () => setF({ category: '' }) }] : []),
    ...(f.brand ? [{ key: 'brand', label: `Brand: ${brandName.get(f.brand) ?? '…'}`, onRemove: () => setF({ brand: '' }) }] : []),
  ];

  const selectedIds = [...selected].filter((id) => all.some((p) => p.id === id));
  const pageAllSelected = shown.length > 0 && shown.every((p) => selected.has(p.id));
  const togglePage = (on: boolean) => setSelected((s) => { const n = new Set(s); shown.forEach((p) => (on ? n.add(p.id) : n.delete(p.id))); return n; });
  const toggleOne = (id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  const exportCsv = (rows: (ProductWithDetails & ProductRow)[]) => downloadCsv(`products-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((p) => ({
    Name: p.name_en, SKU: p.sku || '', Price: p.price, 'Compare price': p.compare_price ?? '', Stock: productStock(p),
    Status: p.is_active ? 'Active' : 'Inactive', Featured: p.is_featured ? 'Yes' : 'No',
    Categories: p.category_ids.map((id) => categoryName.get(id)).filter(Boolean).join('; '), Brand: p.brand_id ? brandName.get(p.brand_id) ?? '' : '', Slug: p.slug,
  })));

  const handleEdit = (product: ProductWithDetails) => navigate(productEditPath(product.slug || product.id));
  const prefetchDetail = (product: ProductWithDetails) => { void queryClient.prefetchQuery(adminProductDetailQuery(product.slug || product.id)); };
  const busy = bulkUpdate.isPending || deleteMutation.isPending || bulkCategoryMutation.isPending || bulkPriceMutation.isPending;

  return (
    <AdminLayout>
      <div className="space-y-5 pb-24">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Products</h2>
            <p className="text-muted-foreground">{all.length} products · {counts.active ?? 0} visible on the site</p>
          </div>
          <div className="flex gap-2">
            <ProductImportDialog />
            <Button variant="outline" onClick={() => exportCsv(filtered)} disabled={!filtered.length}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
            <Button asChild><Link to={PRODUCT_NEW_PATH}><Plus className="mr-2 h-4 w-4" />Add Product</Link></Button>
          </div>
        </div>

        <ViewTabs label="Product views" value={f.view} onChange={(view) => setF({ view })}
          tabs={PRODUCT_VIEWS.map((v) => ({ ...v, count: counts[v.value] }))} />

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search by name or SKU" value={f.q} onChange={(e) => setF({ q: e.target.value })} className="pl-10" aria-label="Search products" />
            </div>
            <Select value={f.category || 'all'} onValueChange={(v) => setF({ category: v === 'all' ? '' : v })}>
              <SelectTrigger className="w-full sm:w-[190px]" aria-label="Category"><SelectValue placeholder="Category" /></SelectTrigger>
              <SelectContent><SelectItem value="all">All categories</SelectItem>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={f.brand || 'all'} onValueChange={(v) => setF({ brand: v === 'all' ? '' : v })}>
              <SelectTrigger className="w-full sm:w-[170px]" aria-label="Brand"><SelectValue placeholder="Brand" /></SelectTrigger>
              <SelectContent><SelectItem value="all">All brands</SelectItem>{brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={f.sort} onValueChange={(sort) => setF({ sort })}>
              <SelectTrigger className="w-full sm:w-[180px]" aria-label="Sort"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
                <SelectItem value="name">Name A–Z</SelectItem>
                <SelectItem value="price_desc">Price: high to low</SelectItem>
                <SelectItem value="price_asc">Price: low to high</SelectItem>
                <SelectItem value="stock_asc">Stock: low to high</SelectItem>
                <SelectItem value="stock_desc">Stock: high to low</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <FilterChips chips={chips} onClear={() => setF({ q: '', category: '', brand: '' })} resultLabel={`${filtered.length} product${filtered.length === 1 ? '' : 's'}`} />
          <BulkBar className="m-3" count={selectedIds.length} noun="product" busy={busy} onClear={() => setSelected(new Set())} actions={[
        { key: 'on', label: 'Activate', icon: <Eye className="h-3.5 w-3.5" />, onClick: () => bulkUpdate.mutate({ ids: selectedIds, patch: { is_active: true } }) },
        { key: 'off', label: 'Deactivate', icon: <EyeOff className="h-3.5 w-3.5" />, onClick: () => bulkUpdate.mutate({ ids: selectedIds, patch: { is_active: false } }) },
        { key: 'feat', label: 'Feature', icon: <Star className="h-3.5 w-3.5" />, onClick: () => bulkUpdate.mutate({ ids: selectedIds, patch: { is_featured: true } }) },
        { key: 'unfeat', label: 'Unfeature', icon: <StarOff className="h-3.5 w-3.5" />, onClick: () => bulkUpdate.mutate({ ids: selectedIds, patch: { is_featured: false } }) },
        { key: 'cat', label: 'Add category', icon: <Tags className="h-3.5 w-3.5" />, onClick: () => setCategoryDialog(true) },
        { key: 'price', label: 'Change price', icon: <Percent className="h-3.5 w-3.5" />, onClick: () => setPriceDialog(true) },
        { key: 'csv', label: 'Export', icon: <Download className="h-3.5 w-3.5" />, onClick: () => exportCsv(all.filter((p) => selected.has(p.id))) },
        { key: 'del', label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, danger: true, onClick: () => setConfirmDelete(selectedIds) },
      ]} />

          {isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-muted-foreground">No products match these filters</p>
          ) : isMobile ? (
            <div className="p-3">
              <ProductCardView products={shown} onEdit={handleEdit} onDelete={(id) => setConfirmDelete([id])}
                onToggleFeatured={(id, is_featured) => toggleFeaturedMutation.mutate({ id, is_featured })}
                onToggleActive={(id, is_active) => toggleActiveMutation.mutate({ id, is_active })}
                getTotalStock={(variants) => variants.reduce((n, v) => n + (Number(v.stock) || 0), 0)} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"><Checkbox checked={pageAllSelected} onCheckedChange={(v) => togglePage(v === true)} aria-label="Select all on this page" /></TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Featured</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((product) => {
                    const stock = productStock(product);
                    const cats = product.category_ids.map((id) => categoryName.get(id)).filter(Boolean);
                    return (
                      <TableRow key={product.id} data-state={selected.has(product.id) ? 'selected' : undefined}>
                        <TableCell><Checkbox checked={selected.has(product.id)} onCheckedChange={(v) => toggleOne(product.id, v === true)} aria-label={`Select ${product.name_en}`} /></TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-muted">
                              {product.images[0] ? (
                                <img src={adminThumbUrl(product.images[0].image_url, 48)} alt={product.name_en} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">No img</div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <button type="button" onClick={() => handleEdit(product)} onMouseEnter={() => prefetchDetail(product)} className="text-left font-medium hover:text-primary hover:underline">{product.name_en}</button>
                              <div className="text-sm text-muted-foreground">SKU: {product.sku || 'N/A'}{product.brand_id && brandName.get(product.brand_id) ? ` · ${brandName.get(product.brand_id)}` : ''}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[200px] text-sm text-muted-foreground">{cats.length ? cats.join(', ') : '—'}</TableCell>
                        <TableCell>
                          <div className="font-medium">৳{product.price}</div>
                          {product.compare_price && <div className="text-sm text-muted-foreground line-through">৳{product.compare_price}</div>}
                        </TableCell>
                        <TableCell className={stock <= 0 ? 'font-semibold text-destructive' : stock <= 5 ? 'font-semibold text-amber-700' : ''}>{stock}</TableCell>
                        <TableCell>
                          <Button variant={product.is_active ? 'default' : 'secondary'} size="sm" disabled={toggleActiveMutation.isPending}
                            aria-label={`Toggle active for ${product.name_en}`} onClick={() => toggleActiveMutation.mutate({ id: product.id, is_active: !product.is_active })}>
                            {product.is_active ? 'Active' : 'Inactive'}
                          </Button>
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" disabled={toggleFeaturedMutation.isPending} aria-label={`Toggle featured for ${product.name_en}`}
                            onClick={() => toggleFeaturedMutation.mutate({ id: product.id, is_featured: !product.is_featured })}>
                            {product.is_featured ? <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" /> : <StarOff className="h-4 w-4 text-muted-foreground" />}
                          </Button>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label={`Edit ${product.name_en}`} onMouseEnter={() => prefetchDetail(product)} onFocus={() => prefetchDetail(product)} onClick={() => handleEdit(product)}><Edit className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" aria-label={`Delete ${product.name_en}`} onClick={() => setConfirmDelete([product.id])}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {filtered.length > 0 && (
            <Paginator page={page} pageSize={size} total={filtered.length} onPage={(p) => setF({ page: String(p) })} onPageSize={(s) => setF({ size: s })} />
          )}
        </div>
      </div>


      <ConfirmDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)} danger confirmLabel="Delete"
        title={confirmDelete && confirmDelete.length > 1 ? `Delete ${confirmDelete.length} products?` : 'Delete this product?'}
        description="This removes the product, its photos and variants for good. Products that are already in orders cannot be deleted; make them Inactive instead."
        onConfirm={() => { if (confirmDelete) deleteMutation.mutate(confirmDelete); setConfirmDelete(null); }} />

      <Dialog open={categoryDialog} onOpenChange={setCategoryDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add a category</DialogTitle><DialogDescription>Adds it to {selectedIds.length} selected product{selectedIds.length === 1 ? '' : 's'}. Their other categories stay.</DialogDescription></DialogHeader>
          <Select value={bulkCategory} onValueChange={setBulkCategory}>
            <SelectTrigger aria-label="Category to add"><SelectValue placeholder="Choose a category" /></SelectTrigger>
            <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCategoryDialog(false)}>Cancel</Button>
            <Button disabled={!bulkCategory || bulkCategoryMutation.isPending} onClick={() => bulkCategoryMutation.mutate({ ids: selectedIds, categoryId: bulkCategory })}>
              {bulkCategoryMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={priceDialog} onOpenChange={setPriceDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Change price</DialogTitle><DialogDescription>Raise or lower the selling price of {selectedIds.length} product{selectedIds.length === 1 ? '' : 's'} by a percentage, rounded to whole taka.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="bulk-price-percent">Percent (use a minus for a discount, e.g. -10)</Label>
            <Input id="bulk-price-percent" type="number" step="1" min="-90" max="500" value={pricePercent} onChange={(e) => setPricePercent(e.target.value)} placeholder="e.g. 10 or -10" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPriceDialog(false)}>Cancel</Button>
            <Button disabled={!pricePercent || Number(pricePercent) === 0 || Number(pricePercent) < -90 || Number(pricePercent) > 500 || bulkPriceMutation.isPending}
              onClick={() => bulkPriceMutation.mutate({ ids: selectedIds, percent: Number(pricePercent) })}>
              {bulkPriceMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default Products;
