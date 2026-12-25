import { useState } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { Link, useNavigate } from 'react-router-dom';
import { PRODUCT_NEW_PATH, adminProductDetailQuery, productEditPath } from '@/lib/adminProductDetail';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/activityLogger';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { Plus, Search, Edit, Trash2, Star, StarOff, Loader2 } from 'lucide-react';
import ProductCardView from '@/components/admin/ProductCardView';
import { ProductWithDetails } from '@/types/database';
import { useIsMobile } from '@/hooks/use-mobile';
import { withProductCosts } from '@/lib/productCosts';

const Products = () => {
  const isMobile = useIsMobile();
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: products, isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select(`
          id, name_en, slug, price, compare_price, sku, is_active, is_featured, created_at,
          product_images (*),
          product_variants (id, stock)
        `)
        .order('sort_order', { referencedTable: 'product_images', ascending: true })
        .limit(1, { referencedTable: 'product_images' })
        .order('created_at', { ascending: false });

      if (error) throw error;

      return data.map((product: any) => ({
        ...product,
        images: product.product_images || [],
        variants: product.product_variants || [],
        categories: product.product_categories?.map((pc: any) => pc.categories).filter(Boolean) || [],
      })) as ProductWithDetails[];
    },
  });

  const toggleFeaturedMutation = useMutation({
    mutationFn: async ({ id, is_featured }: { id: string; is_featured: boolean }) => {
      const { error } = await supabase
        .from('products')
        .update({ is_featured })
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_featured }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products'] });
      const previous = queryClient.getQueryData<ProductWithDetails[]>(['admin-products'])?.find(p => p.id === id)?.is_featured;
      queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_featured } : p));
      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['admin-product-detail'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Product updated' });
    },
    onError: (error, { id }, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_featured: context.previous as boolean } : p));
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from('products')
        .update({ is_active })
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_active }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products'] });
      const previous = queryClient.getQueryData<ProductWithDetails[]>(['admin-products'])?.find(p => p.id === id)?.is_active;
      queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_active } : p));
      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['admin-product-detail'], refetchType: 'none' });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Product updated' });
    },
    onError: (error, { id }, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData<ProductWithDetails[]>(['admin-products'], rows => rows?.map(p => p.id === id ? { ...p, is_active: context.previous as boolean } : p));
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteProductMutation = useMutation({
    mutationFn: async (id: string) => {
      // Delete related data first
      await supabase.from('product_images').delete().eq('product_id', id);
      await supabase.from('product_variants').delete().eq('product_id', id);
      await supabase.from('product_categories').delete().eq('product_id', id);
      
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      toast({ title: 'Product deleted' });
      logActivity({ action: 'delete', entityType: 'product', entityId: id });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const filteredProducts = products?.filter(
    (p) =>
      p.name_en.toLowerCase().includes(search.toLowerCase()) ||
      p.sku?.toLowerCase().includes(search.toLowerCase())
  );

  // Edit opens the full-page editor; the detail request starts on hover/focus so it is usually ready.
  const handleEdit = (product: ProductWithDetails) => navigate(productEditPath(product.slug || product.id));
  const prefetchDetail = (product: ProductWithDetails) => {
    void queryClient.prefetchQuery(adminProductDetailQuery(product.slug || product.id));
  };

  const getTotalStock = (variants: { stock: number }[]) => {
    return (variants || []).reduce((sum, v) => sum + v.stock, 0);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Products</h2>
            <p className="text-muted-foreground">
              Manage your product catalog
            </p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to={PRODUCT_NEW_PATH}>
              <Plus className="mr-2 h-4 w-4" />
              Add Product
            </Link>
          </Button>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search products..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : filteredProducts?.length === 0 ? (
          <p className="text-center py-8 text-muted-foreground">No products found</p>
        ) : isMobile ? (
          <ProductCardView
            products={filteredProducts || []}
            onEdit={handleEdit}
            onDelete={(id) => deleteProductMutation.mutate(id)}
            onToggleFeatured={(id, is_featured) => toggleFeaturedMutation.mutate({ id, is_featured })}
            onToggleActive={(id, is_active) => toggleActiveMutation.mutate({ id, is_active })}
            getTotalStock={getTotalStock}
          />
        ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Featured</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredProducts?.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-12 rounded-md bg-muted overflow-hidden">
                          {product.images[0] ? (
                            <img
                              src={adminThumbUrl(product.images[0].image_url, 48)}
                              alt={product.name_en}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-muted-foreground text-xs">
                              No img
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="font-medium">{product.name_en}</div>
                          <div className="text-sm text-muted-foreground">
                            SKU: {product.sku || 'N/A'}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>৳{product.price}</div>
                      {product.compare_price && (
                        <div className="text-sm text-muted-foreground line-through">
                          ৳{product.compare_price}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>{getTotalStock(product.variants || [])}</TableCell>
                    <TableCell>
                      <Button
                        variant={product.is_active ? 'default' : 'secondary'}
                        size="sm"
                        disabled={toggleActiveMutation.isPending}
                        aria-label={`Toggle active for ${product.name_en}`}
                        onClick={() =>
                          toggleActiveMutation.mutate({
                            id: product.id,
                            is_active: !product.is_active,
                          })
                        }
                      >
                        {product.is_active ? 'Active' : 'Inactive'}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={toggleFeaturedMutation.isPending}
                        aria-label={`Toggle featured for ${product.name_en}`}
                        onClick={() =>
                          toggleFeaturedMutation.mutate({
                            id: product.id,
                            is_featured: !product.is_featured,
                          })
                        }
                      >
                        {product.is_featured ? (
                          <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                        ) : (
                          <StarOff className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${product.name_en}`}
                          onMouseEnter={() => prefetchDetail(product)}
                          onFocus={() => prefetchDetail(product)}
                          onClick={() => handleEdit(product)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteProductMutation.mutate(product.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default Products;
