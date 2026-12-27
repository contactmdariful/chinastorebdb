import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { useColors } from '@/hooks/useColors';
import { useSizes } from '@/hooks/useSizes';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, Package, Palette, ImagePlus, X, Ruler } from 'lucide-react';
import { toast } from 'sonner';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';

export interface VariantStock {
  sizeId: string | null;
  sizeName: string | null;
  colorId: string | null;
  colorName: string | null;
  colorHex: string | null;
  stock: number;
  imageUrl: string | null;
  /** Own price of this size/pack; null = same as the product. */
  price?: number | null;
  comparePrice?: number | null;
  /** Weight of one unit in grams (courier and pack label). */
  weightG?: number | null;
}

interface VariantMatrixProps {
  variants: VariantStock[];
  onChange: (variants: VariantStock[]) => void;
}

const sameOption = (v: VariantStock, colorId: string | null, sizeId: string | null) => v.colorId === colorId && v.sizeId === sizeId;
const num = (raw: string): number | null => {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const VariantMatrix = ({ variants, onChange }: VariantMatrixProps) => {
  const { data: colors, isLoading: colorsLoading } = useColors();
  const { data: sizes, isLoading: sizesLoading } = useSizes();

  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [enableColors, setEnableColors] = useState(false);
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [enableSizes, setEnableSizes] = useState(false);
  const [defaultStock, setDefaultStock] = useState(0);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);

  // Initialize selections from existing variants
  useEffect(() => {
    if (variants.length > 0) {
      const colorIds = [...new Set(variants.map(v => v.colorId).filter(Boolean) as string[])];
      const sizeIds = [...new Set(variants.map(v => v.sizeId).filter(Boolean) as string[])];
      setSelectedColors(colorIds);
      setEnableColors(colorIds.length > 0);
      setSelectedSizes(sizeIds);
      setEnableSizes(sizeIds.length > 0);
      if (colorIds.length === 0 && sizeIds.length === 0) {
        setDefaultStock(variants[0].stock);
      }
    }
  }, []);

  // Rebuild the rows (colour x size) when the picks change, keeping what was typed for rows that stay.
  useEffect(() => {
    if (!colors || !sizes) return;

    const colorPicks: (string | null)[] = enableColors && selectedColors.length > 0 ? selectedColors : [null];
    const sizePicks: (string | null)[] = enableSizes && selectedSizes.length > 0 ? selectedSizes : [null];
    const plain = colorPicks[0] === null && sizePicks[0] === null;
    const newVariants: VariantStock[] = [];

    for (const colorId of colorPicks) {
      for (const sizeId of sizePicks) {
        const color = colorId ? colors.find(c => c.id === colorId) : null;
        const size = sizeId ? sizes.find(z => z.id === sizeId) : null;
        const existing = variants.find(v => sameOption(v, colorId, sizeId));
        // A colour keeps one picture for all of its sizes.
        const colorImage = colorId ? variants.find(v => v.colorId === colorId && v.imageUrl)?.imageUrl ?? null : null;
        newVariants.push({
          sizeId,
          sizeName: size?.name || null,
          colorId,
          colorName: color?.name || null,
          colorHex: color?.hex_code || null,
          stock: plain ? defaultStock : existing?.stock || 0,
          imageUrl: existing?.imageUrl || colorImage,
          price: existing?.price ?? null,
          comparePrice: existing?.comparePrice ?? null,
          weightG: existing?.weightG ?? null,
        });
      }
    }

    onChange(newVariants);
  }, [selectedColors, enableColors, selectedSizes, enableSizes, colors, sizes, defaultStock]);

  const updateRow = (colorId: string | null, sizeId: string | null, patch: Partial<VariantStock>) => {
    if (colorId === null && sizeId === null && patch.stock !== undefined) {
      setDefaultStock(patch.stock);
      return;
    }
    onChange(variants.map(v => (sameOption(v, colorId, sizeId) ? { ...v, ...patch } : v)));
  };

  const handleImageUpload = async (colorId: string, file: File) => {
    setUploadingFor(colorId);
    try {
      const uploadImage = await prepareImageUpload(file);
      const filePath = `variants/${colorId}-${Date.now()}.webp`;
      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(filePath, uploadImage, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp', upsert: true });
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('product-images')
        .getPublicUrl(filePath);

      onChange(variants.map(v => (v.colorId === colorId ? { ...v, imageUrl: publicUrl } : v)));
      toast.success('Image uploaded');
    } catch (err) {
      toast.error('Upload failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setUploadingFor(null);
    }
  };

  const removeImage = (colorId: string) => {
    onChange(variants.map(v => (v.colorId === colorId ? { ...v, imageUrl: null } : v)));
  };

  const toggle = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setter(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const totalStock = variants.length > 0 && (enableColors || enableSizes) ? variants.reduce((sum, v) => sum + v.stock, 0) : defaultStock;
  const hasPicks = (enableColors && selectedColors.length > 0) || (enableSizes && selectedSizes.length > 0);

  if (colorsLoading || sizesLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const rowLabel = (v: VariantStock) => [v.colorName, v.sizeName].filter(Boolean).join(' · ');
  const colorGroups = selectedColors.filter(id => enableColors && colors?.some(c => c.id === id));

  return (
    <div className="space-y-6">
      {/* Color toggle */}
      <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
        <Checkbox
          id="use-colors"
          checked={enableColors}
          onCheckedChange={(checked) => {
            setEnableColors(checked as boolean);
            if (!checked) setSelectedColors([]);
          }}
        />
        <Label htmlFor="use-colors" className="cursor-pointer flex items-center gap-2">
          <Palette className="h-4 w-4" />
          This product has color variants
        </Label>
      </div>

      {enableColors && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-muted-foreground" />
            <Label className="text-base font-semibold">Select Colors</Label>
            <Badge variant="secondary">{selectedColors.length} selected</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {colors?.map((color) => (
              <button
                key={color.id}
                type="button"
                onClick={() => toggle(setSelectedColors, color.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                  selectedColors.includes(color.id)
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-input'
                }`}
              >
                <span className="w-4 h-4 rounded-full border border-border" style={{ backgroundColor: color.hex_code }} />
                {color.name}
              </button>
            ))}
          </div>
          {colors?.length === 0 && (
            <p className="text-sm text-muted-foreground">No colors available. Add colors from Settings.</p>
          )}
        </div>
      )}

      {/* Size / pack toggle */}
      <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
        <Checkbox
          id="use-sizes"
          checked={enableSizes}
          onCheckedChange={(checked) => {
            setEnableSizes(checked as boolean);
            if (!checked) setSelectedSizes([]);
          }}
        />
        <Label htmlFor="use-sizes" className="cursor-pointer flex items-center gap-2">
          <Ruler className="h-4 w-4" />
          This product has sizes or packs (e.g. M, L, 42, 1 kg, 500 g)
        </Label>
      </div>

      {enableSizes && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-muted-foreground" />
            <Label className="text-base font-semibold">Select Sizes / Packs</Label>
            <Badge variant="secondary">{selectedSizes.length} selected</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {sizes?.map((size) => (
              <button
                key={size.id}
                type="button"
                onClick={() => toggle(setSelectedSizes, size.id)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                  selectedSizes.includes(size.id)
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-input'
                }`}
              >
                {size.name}
              </button>
            ))}
          </div>
          {sizes?.length === 0 && (
            <p className="text-sm text-muted-foreground">No sizes yet. Add sizes or packs (for example "500 g") from Settings → Sizes.</p>
          )}
        </div>
      )}

      {/* Colour pictures (one per colour, shared by its sizes) */}
      {colorGroups.length > 0 && (
        <div className="space-y-3">
          <Label className="text-base font-semibold">Color Images</Label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {colorGroups.map(colorId => {
              const color = colors?.find(c => c.id === colorId);
              const imageUrl = variants.find(v => v.colorId === colorId)?.imageUrl || null;
              const isUploading = uploadingFor === colorId;
              return (
                <div key={colorId} className="p-3 rounded-lg border border-border">
                  <div className="flex items-center gap-3">
                    {imageUrl ? (
                      <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-border">
                        <img src={getOptimizedImageUrl(imageUrl, 80)} alt={color?.name || ''} className="w-full h-full object-cover" />
                        <button type="button" aria-label={`Remove ${color?.name} image`} onClick={() => removeImage(colorId)}
                          className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground rounded-full p-0.5">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <label className="w-16 h-16 rounded-lg border-2 border-dashed border-border flex items-center justify-center cursor-pointer hover:border-primary/50 transition-colors">
                        {isUploading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
                        <input type="file" accept="image/*" className="hidden" disabled={isUploading}
                          onChange={(e) => { const file = e.target.files?.[0]; if (file) handleImageUpload(colorId, file); }} />
                      </label>
                    )}
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full border border-border" style={{ backgroundColor: color?.hex_code }} />
                      <Label className="text-sm font-semibold">{color?.name}</Label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stock, price and weight per row */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">Stock, Price & Weight</Label>
          <Badge variant="outline" className="gap-1">
            <Package className="h-3 w-3" />
            Total: {totalStock}
          </Badge>
        </div>

        {hasPicks ? (
          <div className="space-y-3">
            {variants.map(v => (
              <div key={`${v.colorId ?? 'x'}-${v.sizeId ?? 'x'}`} className="p-3 rounded-lg border border-border space-y-2">
                <div className="flex items-center gap-2">
                  {v.colorHex && <span className="w-4 h-4 rounded-full border border-border" style={{ backgroundColor: v.colorHex }} />}
                  <Label className="text-sm font-semibold">{rowLabel(v)}</Label>
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div>
                    <Label className="text-xs text-muted-foreground">Stock</Label>
                    <Input type="number" min="0" value={v.stock}
                      onChange={(e) => updateRow(v.colorId, v.sizeId, { stock: parseInt(e.target.value) || 0 })} className="h-9 text-sm" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Price (৳)</Label>
                    <Input type="number" min="0" step="0.01" value={v.price ?? ''} placeholder="Same as product"
                      onChange={(e) => updateRow(v.colorId, v.sizeId, { price: num(e.target.value) })} className="h-9 text-sm" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Old price (৳)</Label>
                    <Input type="number" min="0" step="0.01" value={v.comparePrice ?? ''} placeholder="Optional"
                      onChange={(e) => updateRow(v.colorId, v.sizeId, { comparePrice: num(e.target.value) })} className="h-9 text-sm" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Weight (g)</Label>
                    <Input type="number" min="0" step="1" value={v.weightG ?? ''} placeholder="Optional"
                      onChange={(e) => updateRow(v.colorId, v.sizeId, { weightG: num(e.target.value) })} className="h-9 text-sm" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="max-w-xs">
            <Input type="number" min="0" value={defaultStock}
              onChange={(e) => setDefaultStock(parseInt(e.target.value) || 0)} className="h-9 text-sm" placeholder="Enter stock quantity" />
          </div>
        )}
      </div>

      {!hasPicks && defaultStock === 0 && (
        <div className="text-center p-6 border rounded-lg bg-muted/30">
          <Package className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Enter stock quantity above</p>
        </div>
      )}
    </div>
  );
};

export default VariantMatrix;
