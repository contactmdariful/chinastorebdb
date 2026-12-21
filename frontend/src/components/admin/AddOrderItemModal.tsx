import { useState } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search, Plus, Minus, Package } from 'lucide-react';
import { withProductCosts } from '@/lib/productCosts';

interface ProductVariant {
  id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sizes: { id: string; name: string } | null;
  colors: { id: string; name: string; hex_code: string } | null;
}

interface ProductWithVariants {
  id: string;
  name_en: string;
  price: number;
  cost_price: number | null;
  product_variants: ProductVariant[];
  product_images: { image_url: string }[];
}

interface AddOrderItemModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  onItemAdded: () => void;
}

const AddOrderItemModal = ({ open, onOpenChange, orderId, onItemAdded }: AddOrderItemModalProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductWithVariants | null>(null);
  const [selectedSizeId, setSelectedSizeId] = useState<string | null>(null);
  const [selectedColorId, setSelectedColorId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);

  const { data: products, isLoading } = useQuery({
    queryKey: ['admin-products-search-variants', searchQuery],
    queryFn: async () => {
      let query = supabase
        .from('products')
        .select(`
          id,
          name_en,
          price,
          product_variants (
            id,
            size_id,
            color_id,
            stock,
            sizes (id, name),
            colors (id, name, hex_code)
          ),
          product_images (image_url)
        `)
        .eq('is_active', true)
        .order('name_en');

      if (searchQuery.trim()) {
        query = query.ilike('name_en', `%${searchQuery}%`);
      }

      query = query.limit(20);

      const { data: rows, error } = await query;
      if (error) throw error;
      // Purchase cost is staff-only and comes from staff_product_costs().
      const data = await withProductCosts(rows ?? []);
      return data as ProductWithVariants[];
    },
    enabled: open,
  });

  // Get unique sizes and colors from variants
  const availableSizes = selectedProduct?.product_variants
    .filter(v => v.sizes && v.stock > 0)
    .reduce((acc, v) => {
      if (v.sizes && !acc.find(s => s.id === v.sizes!.id)) {
        acc.push(v.sizes);
      }
      return acc;
    }, [] as { id: string; name: string }[]) || [];

  const availableColors = selectedProduct?.product_variants
    .filter(v => {
      // Filter colors based on selected size
      if (selectedSizeId) {
        return v.size_id === selectedSizeId && v.colors && v.stock > 0;
      }
      return v.colors && v.stock > 0;
    })
    .reduce((acc, v) => {
      if (v.colors && !acc.find(c => c.id === v.colors!.id)) {
        acc.push(v.colors);
      }
      return acc;
    }, [] as { id: string; name: string; hex_code: string }[]) || [];

  // Find the selected variant and its stock
  const selectedVariant = selectedProduct?.product_variants.find(v => {
    const sizeMatch = selectedSizeId ? v.size_id === selectedSizeId : v.size_id === null;
    const colorMatch = selectedColorId ? v.color_id === selectedColorId : v.color_id === null;
    return sizeMatch && colorMatch;
  });
  const selectedVariantStock = selectedVariant?.stock || 0;

  // Check if selection is complete
  const hasColors = availableColors.length > 0;
  const hasSizes = availableSizes.length > 0;
  const isSelectionComplete = 
    (!hasSizes || selectedSizeId) && 
    (!hasColors || selectedColorId) &&
    selectedVariantStock > 0;

  const handleAddItem = async () => {
    if (!selectedProduct || !isSelectionComplete) return;

    setIsAdding(true);
    try {
      const itemTotal = selectedProduct.price * quantity;
      
      // Get size and color names for display
      const sizeName = selectedVariant?.sizes?.name || '';
      const colorName = selectedVariant?.colors?.name || null;

      // Insert new order item
      const { error: insertError } = await supabase
        .from('order_items')
        .insert({
          order_id: orderId,
          product_id: selectedProduct.id,
          product_name: selectedProduct.name_en,
          product_price: selectedProduct.price,
          cost_price: selectedProduct.cost_price || 0,
          size: sizeName as any, // Size name stored in size field
          color: colorName,
          quantity,
          total: itemTotal,
        });

      if (insertError) throw insertError;

      // Get current order to recalculate totals
      const { data: currentOrder, error: orderError } = await supabase
        .from('orders')
        .select('subtotal, shipping_cost, discount_amount')
        .eq('id', orderId)
        .single();

      if (orderError) throw orderError;

      const newSubtotal = Number(currentOrder.subtotal) + itemTotal;
      const discountAmount = Number(currentOrder.discount_amount) || 0;
      const newTotal = newSubtotal + Number(currentOrder.shipping_cost) - discountAmount;

      // Update order totals
      const { error: updateError } = await supabase
        .from('orders')
        .update({
          subtotal: newSubtotal,
          total: newTotal,
        })
        .eq('id', orderId);

      if (updateError) throw updateError;

      onItemAdded();
      handleClose();
    } catch (error) {
      console.error('Error adding item:', error);
    } finally {
      setIsAdding(false);
    }
  };

  const handleClose = () => {
    setSearchQuery('');
    setSelectedProduct(null);
    setSelectedSizeId(null);
    setSelectedColorId(null);
    setQuantity(1);
    onOpenChange(false);
  };

  // Get variant count for product list
  const getVariantCount = (product: ProductWithVariants) => {
    return product.product_variants.filter(v => v.stock > 0).length;
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Add Item to Order
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Search */}
          <div className="space-y-2">
            <Label>Search Products</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* Product List */}
          {!selectedProduct && (
            <div className="max-h-60 overflow-y-auto border rounded-md">
              {isLoading ? (
                <div className="p-4 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto" />
                </div>
              ) : products?.length === 0 ? (
                <div className="p-4 text-center text-muted-foreground">
                  No products found
                </div>
              ) : (
                products?.map((product) => (
                  <button
                    key={product.id}
                    className="w-full flex items-center gap-3 p-3 hover:bg-muted/50 transition-colors border-b last:border-0 text-left"
                    onClick={() => setSelectedProduct(product)}
                  >
                    {product.product_images?.[0]?.image_url ? (
                      <img
                        src={adminThumbUrl(product.product_images[0].image_url, 48)}
                        loading="lazy"
                        decoding="async"
                        alt={product.name_en}
                        className="h-12 w-12 object-cover rounded"
                      />
                    ) : (
                      <div className="h-12 w-12 bg-muted rounded flex items-center justify-center">
                        <Package className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{product.name_en}</div>
                      <div className="text-sm text-muted-foreground">৳{product.price}</div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {getVariantCount(product)} variants available
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Selected Product */}
          {selectedProduct && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                {selectedProduct.product_images?.[0]?.image_url ? (
                  <img
                    src={adminThumbUrl(selectedProduct.product_images[0].image_url, 64)}
                    alt={selectedProduct.name_en}
                    className="h-16 w-16 object-cover rounded"
                  />
                ) : (
                  <div className="h-16 w-16 bg-muted rounded flex items-center justify-center">
                    <Package className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <div className="flex-1">
                  <div className="font-medium">{selectedProduct.name_en}</div>
                  <div className="text-lg font-semibold">৳{selectedProduct.price}</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedProduct(null);
                    setSelectedSizeId(null);
                    setSelectedColorId(null);
                  }}
                >
                  Change
                </Button>
              </div>

              {/* Size Selection */}
              {hasSizes && (
                <div className="space-y-2">
                  <Label>Select Size</Label>
                  <div className="flex flex-wrap gap-2">
                    {availableSizes.map((size) => {
                      // Calculate total stock for this size
                      const sizeStock = selectedProduct.product_variants
                        .filter(v => v.size_id === size.id && v.stock > 0)
                        .reduce((sum, v) => sum + v.stock, 0);
                      
                      return (
                        <Button
                          key={size.id}
                          type="button"
                          variant={selectedSizeId === size.id ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setSelectedSizeId(size.id);
                            setSelectedColorId(null); // Reset color when size changes
                            setQuantity(1);
                          }}
                        >
                          {size.name}
                          <Badge variant="secondary" className="ml-1 text-xs">
                            {sizeStock}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Color Selection */}
              {hasColors && (!hasSizes || selectedSizeId) && (
                <div className="space-y-2">
                  <Label>Select Color</Label>
                  <div className="flex flex-wrap gap-2">
                    {availableColors.map((color) => {
                      // Get stock for this specific size-color combination
                      const colorStock = selectedProduct.product_variants
                        .filter(v => 
                          (!selectedSizeId || v.size_id === selectedSizeId) && 
                          v.color_id === color.id && 
                          v.stock > 0
                        )
                        .reduce((sum, v) => sum + v.stock, 0);
                      
                      return (
                        <Button
                          key={color.id}
                          type="button"
                          variant={selectedColorId === color.id ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => {
                            setSelectedColorId(color.id);
                            setQuantity(1);
                          }}
                          className="flex items-center gap-2"
                        >
                          <span 
                            className="w-4 h-4 rounded-full border border-border" 
                            style={{ backgroundColor: color.hex_code }} 
                          />
                          {color.name}
                          <Badge variant="secondary" className="ml-1 text-xs">
                            {colorStock}
                          </Badge>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity */}
              {isSelectionComplete && (
                <div className="space-y-2">
                  <Label>Quantity (Max: {selectedVariantStock})</Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      disabled={quantity <= 1}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      max={selectedVariantStock}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.min(selectedVariantStock, Math.max(1, parseInt(e.target.value) || 1)))}
                      className="w-20 text-center"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(Math.min(selectedVariantStock, quantity + 1))}
                      disabled={quantity >= selectedVariantStock}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {/* Total */}
              {isSelectionComplete && (
                <div className="flex justify-between items-center p-3 bg-primary/5 rounded-lg">
                  <span className="font-medium">Item Total</span>
                  <span className="text-lg font-bold">৳{selectedProduct.price * quantity}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            onClick={handleAddItem}
            disabled={!selectedProduct || !isSelectionComplete || isAdding}
          >
            {isAdding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Add Item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddOrderItemModal;
