import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ProductVariant } from '@/types/database';
import { Minus, Plus, Package, Check } from 'lucide-react';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { hasOwnPrices, isNoSize, pickVariant, sizeOptions, variantComparePrice, variantPrice } from '@/lib/variantOptions';

interface SizeSelectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variants?: ProductVariant[];
  onSelect: (size: string, quantity: number, color?: string, price?: number, comparePrice?: number | null) => void;
  productName?: string;
  productPrice?: number;
  productImage?: string;
}

const SizeSelectionModal = ({
  open,
  onOpenChange,
  variants = [],
  onSelect,
  productName,
  productPrice,
  productImage,
}: SizeSelectionModalProps) => {
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);

  const getAvailableColors = () => {
    if (variants.length === 0) return [];
    const colorMap = new Map<string, { name: string; hexCode: string; stock: number }>();
    variants.forEach(v => {
      if (v.color && v.stock > 0) {
        const existing = colorMap.get(v.color.name);
        if (existing) {
          existing.stock += v.stock;
        } else {
          colorMap.set(v.color.name, {
            name: v.color.name,
            hexCode: v.color.hex_code,
            stock: v.stock
          });
        }
      }
    });
    return Array.from(colorMap.values());
  };

  const availableColors = getAvailableColors();

  const hasSizes = variants.some(v => v.size);
  // Sizes on offer for the picked colour; a colour comes first when the product has colours.
  const sizeChoices = hasSizes && (availableColors.length === 0 || selectedColor) ? sizeOptions(variants, selectedColor) : [];
  const picked = pickVariant(variants, selectedSize, selectedColor);
  const ownPrices = hasOwnPrices(variants);
  const unitPrice = productPrice === undefined ? undefined : ownPrices && (selectedSize || !hasSizes) ? variantPrice(productPrice, picked) : productPrice;
  const unitCompare = productPrice === undefined || !ownPrices || !selectedSize ? null : variantComparePrice(null, picked);

  const getSelectedStock = () => {
    if (hasSizes) {
      if (!selectedSize) return 0;
      return variants
        .filter(v => v.size?.name === selectedSize && (!selectedColor || !v.color || v.color.name === selectedColor))
        .reduce((sum, v) => sum + v.stock, 0);
    }
    if (selectedColor) {
      return variants
        .filter(v => v.color?.name === selectedColor)
        .reduce((sum, v) => sum + v.stock, 0);
    }
    if (availableColors.length === 0) {
      return variants.reduce((sum, v) => sum + v.stock, 0);
    }
    return 0;
  };

  const selectedStock = getSelectedStock();

  const canConfirm = () => {
    if (availableColors.length > 0 && !selectedColor) return false;
    if (hasSizes && !selectedSize) return false;
    return selectedStock > 0 && quantity > 0;
  };

  const reset = () => {
    setSelectedColor(null);
    setSelectedSize(null);
    setQuantity(1);
  };

  const handleConfirm = () => {
    if (canConfirm()) {
      onSelect(selectedSize && !isNoSize(selectedSize) ? selectedSize : 'Default', quantity, selectedColor || undefined, unitPrice, unitCompare);
      onOpenChange(false);
      reset();
    }
  };

  const handleClose = (isOpen: boolean) => {
    if (!isOpen) reset();
    onOpenChange(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden">
        {/* Product Header */}
        {(productName || productImage) && (
          <div className="flex items-center gap-3 p-4 pb-0">
            {productImage && (
              <div className="w-16 h-16 rounded-xl overflow-hidden border border-border shrink-0 bg-muted">
                <img
                  src={getOptimizedImageUrl(productImage, 128)}
                  alt={productName || 'Product'}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  decoding="async"
                  width={64}
                  height={64}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-sm line-clamp-2 text-foreground">{productName}</h3>
              {unitPrice !== undefined && (
                <p className="text-primary font-bold text-lg mt-0.5">
                  ৳{unitPrice}
                  {unitCompare ? <span className="ml-2 text-xs font-normal text-muted-foreground line-through">৳{unitCompare}</span> : null}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="px-4 pt-3 pb-4 space-y-4">
          <DialogHeader className="p-0">
            <DialogTitle className="text-base">Select Options</DialogTitle>
          </DialogHeader>
          
          {/* Color Selection */}
          {availableColors.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-sm font-medium text-muted-foreground">Color</p>
              <div className="grid grid-cols-2 gap-2">
                {availableColors.map((colorInfo) => {
                  const isSelected = selectedColor === colorInfo.name;
                  return (
                    <button
                      key={colorInfo.name}
                      onClick={() => { setSelectedColor(colorInfo.name); setSelectedSize(null); setQuantity(1); }}
                      className={`relative flex items-center gap-2.5 px-3 py-2.5 rounded-xl border-2 transition-all text-left ${
                        isSelected 
                          ? 'border-primary bg-primary/5 shadow-sm' 
                          : 'border-border hover:border-primary/40 hover:bg-muted/50'
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                          <Check className="h-3 w-3 text-primary-foreground" />
                        </div>
                      )}
                      <span 
                        className="w-6 h-6 rounded-full border-2 border-border shadow-inner shrink-0"
                        style={{ backgroundColor: colorInfo.hexCode }}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-sm font-medium block truncate">{colorInfo.name}</span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Package className="h-3 w-3" />
                          {colorInfo.stock} in stock
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Size / pack selection */}
          {sizeChoices.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-sm font-medium text-muted-foreground">Size / Pack</p>
              <div className="grid grid-cols-2 gap-2">
                {sizeChoices.map((opt) => {
                  const isSelected = selectedSize === opt.name;
                  const out = opt.stock <= 0;
                  return (
                    <button
                      key={opt.name}
                      type="button"
                      disabled={out}
                      onClick={() => { setSelectedSize(opt.name); setQuantity(1); }}
                      className={`flex flex-col rounded-xl border-2 px-3 py-2 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                        isSelected ? 'border-primary bg-primary/5 shadow-sm' : 'border-border hover:border-primary/40 hover:bg-muted/50'
                      }`}
                    >
                      <span className="text-sm font-medium">{opt.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {out ? 'Out of stock' : opt.price != null ? `৳${opt.price}` : `${opt.stock} in stock`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity Selection */}
          {(availableColors.length === 0 || selectedColor) && (!hasSizes || selectedSize) && selectedStock > 0 && (
            <div className="space-y-3 pt-3 border-t border-border">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-muted-foreground">Quantity</p>
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Package className="h-3 w-3" />
                  {selectedStock} available
                </span>
              </div>
              <div className="flex items-center justify-center gap-4">
                <Button aria-label="Decrease quantity" variant="outline" size="icon" className="h-11 w-11 rounded-xl" onClick={() => setQuantity(Math.max(1, quantity - 1))} disabled={quantity <= 1}>
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="text-2xl font-bold w-12 text-center tabular-nums">{quantity}</span>
                <Button aria-label="Increase quantity" variant="outline" size="icon" className="h-11 w-11 rounded-xl" onClick={() => setQuantity(Math.min(selectedStock, quantity + 1))} disabled={quantity >= selectedStock}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          <Button className="w-full h-11 rounded-xl font-semibold" disabled={!canConfirm()} onClick={handleConfirm}>
            Confirm Selection
            {canConfirm() && unitPrice && (
              <span className="ml-2 opacity-80">• ৳{unitPrice * quantity}</span>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SizeSelectionModal;
