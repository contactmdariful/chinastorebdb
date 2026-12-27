import { useState, useRef, useEffect, useMemo, lazy, Suspense } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { slugify, slugOr } from '@/lib/slugify';
import { logActivity } from '@/lib/activityLogger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { format } from '@/lib/bdDate';
import { Loader2, Plus, X, Upload, Image as ImageIcon, Trash2, FolderOpen, ArrowLeft, Star, ChevronLeft, ChevronRight, GripVertical } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { ProductWithDetails, Category } from '@/types/database';
import MediaLibraryModal from './MediaLibraryModal';
import VariantMatrix, { VariantStock } from './VariantMatrix';
import { saveProductRelations } from '@/lib/adminProductSave';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { useActiveBrands, useCreateBrand } from '@/hooks/useBrands';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

// TipTap is heavy; load it only when the product form opens (never on the storefront).
const ProductDescriptionEditor = lazy(() => import('./description/ProductDescriptionEditor'));
import { descriptionHtmlUpdate } from '@/lib/richDescription';
import { productFormSnapshot } from '@/lib/productFormSnapshot';
import { normalizeTiers } from '@/lib/quantityTiers';
import type { Json } from '@/integrations/supabase/types';
import { CrossSellPicker, QuantityTiersEditor } from './ProductOffersFields';

interface ProductFormProps {
  product?: ProductWithDetails | null;
  /** Called after a successful save with the product id and whether it was created. */
  onSuccess: (productId: string, created: boolean) => void;
  /** 'page' adds the top action bar (Back, Active, View, Save) and unsaved-change guards. */
  variant?: 'dialog' | 'page';
  /** Page mode: where "Back" goes. */
  backTo?: string;
}

function initialFormData(product?: ProductWithDetails | null) {
  return {
    name_en: product?.name_en || '',
    slug: product?.slug || '',
    description_en: product?.description_en || '',
    description_html: product?.description_html || '',
    short_description: product?.short_description || '',
    price: product?.price?.toString() || '',
    compare_price: product?.compare_price?.toString() || '',
    cost_price: product?.cost_price?.toString() || '',
    extra_cost: product?.extra_cost?.toString() || '',
    sku: product?.sku || '',
    video_url: product?.video_url || '',
    is_active: product?.is_active ?? true,
    is_featured: product?.is_featured ?? false,
    free_shipping: product?.free_shipping ?? false,
    brand_id: product?.brand_id || '',
    // Dhaka wall time for <input type="datetime-local">.
    offer_ends_at: product?.offer_ends_at ? format(new Date(product.offer_ends_at), "yyyy-MM-dd'T'HH:mm") : '',
    warranty_text: product?.warranty_text || '',
    warranty_terms: product?.warranty_terms || '',
    faqs: (product?.faqs || []).map((f) => ({ q: f.q || '', a: f.a || '' })),
    highlights: (product?.highlights || []).join('\n'),
    quantity_tiers: (product?.quantity_tiers || []).map((t) => ({ qty: String(t.qty), price: String(t.price) })),
    cross_sell_ids: product?.cross_sell_ids || [],
  };
}

function snapshotFromProduct(product?: ProductWithDetails | null): string {
  return productFormSnapshot({
    form: initialFormData(product),
    simpleStock: product?.variants?.find(v => !v.size_id && !v.color_id)?.stock?.toString() || '0',
    variants: (product?.variants || []).map(v => ({ sizeId: v.size_id, colorId: v.color_id, stock: v.stock, imageUrl: v.image_url || null, price: v.price ?? null, comparePrice: v.compare_price ?? null, weightG: v.weight_g ?? null })),
    specs: (product?.specifications || []).map(s => ({ spec_key: s.spec_key, spec_value: s.spec_value })),
    categories: product?.categories?.map((c) => c.id) || [],
    images: product?.images?.map((i) => ({ url: i.image_url, alt: i.alt_text || '' })) || [],
  });
}

/** A folded part of the product form: its title and a short status show; the fields open on click. */
function Fold({ title, meta, children }: { title: string; meta: string; children: React.ReactNode }) {
  return (
    <details className="group py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 text-sm font-semibold font-bangla">
        <span>{title} <span className="font-normal text-muted-foreground">· {meta}</span></span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="space-y-4 pt-3">{children}</div>
    </details>
  );
}

const ProductForm = ({ product, onSuccess, variant = 'dialog', backTo = '/admin/products' }: ProductFormProps) => {
  const [formData, setFormData] = useState(() => initialFormData(product));
  const [formInstance] = useState(() => Math.random().toString(36).slice(2, 8));

  // Calculate profit margin
  const sellingPrice = parseFloat(formData.price) || 0;
  const costPrice = (parseFloat(formData.cost_price) || 0) + (parseFloat(formData.extra_cost) || 0);
  const profitAmount = sellingPrice - costPrice;
  const profitMargin = sellingPrice > 0 ? (profitAmount / sellingPrice) * 100 : 0;

  // Simple stock for products without variants
  const [simpleStock, setSimpleStock] = useState<string>(
    product?.variants?.find(v => !v.size_id && !v.color_id)?.stock?.toString() || '0'
  );

  // Variant state
  const [variants, setVariants] = useState<VariantStock[]>([]);
  const existingVariants = product?.variants;

  // Specifications state
  const [specs, setSpecs] = useState<Array<{ spec_key: string; spec_value: string }>>([]);
  const existingSpecs = product?.specifications;

  // Initialize variants from existing product
  useEffect(() => {
    if (existingVariants && existingVariants.length > 0) {
      setVariants(existingVariants.map(v => ({
        sizeId: v.size_id,
        sizeName: v.size?.name || null,
        colorId: v.color_id,
        colorName: v.color?.name || null,
        colorHex: v.color?.hex_code || null,
        stock: v.stock,
        imageUrl: v.image_url || null,
        price: v.price ?? null,
        comparePrice: v.compare_price ?? null,
        weightG: v.weight_g ?? null,
      })));
    }
  }, [existingVariants]);

  // Initialize specs from existing product
  useEffect(() => {
    if (existingSpecs && existingSpecs.length > 0) {
      setSpecs(existingSpecs.map(s => ({ spec_key: s.spec_key, spec_value: s.spec_value })));
    }
  }, [existingSpecs]);

  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    product?.categories?.map((c) => c.id) || []
  );

  const [imageUrl, setImageUrl] = useState('');
  const [images, setImages] = useState<{ url: string; alt: string }[]>(
    product?.images?.map((i) => ({ url: i.image_url, alt: i.alt_text || '' })) || []
  );
  const [isUploading, setIsUploading] = useState(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { toast } = useToast();

  // Unsaved-change tracking (page mode): compare against the loaded/saved product.
  const currentSnapshot = productFormSnapshot({
    form: formData, simpleStock, variants, specs, categories: selectedCategories, images,
  });
  const savedSnapshot = useRef<string | null>(null);
  const productSnapshot = useMemo(() => snapshotFromProduct(product), [product]);
  useEffect(() => { savedSnapshot.current = null; }, [productSnapshot]);
  const dirty = currentSnapshot !== (savedSnapshot.current ?? productSnapshot);
  useEffect(() => {
    if (variant !== 'page' || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [variant, dirty]);
  const queryClient = useQueryClient();

  const { data: activeBrands } = useActiveBrands();
  const createBrand = useCreateBrand();
  const [showQuickBrand, setShowQuickBrand] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');
  const [showQuickCategory, setShowQuickCategory] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatType, setQuickCatType] = useState('product_type');

  const { data: categories } = useQuery({
    queryKey: ['categories-all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('type')
        .order('sort_order');
      if (error) throw error;
      return data as Category[];
    },
  });

  const categoriesByType = categories?.reduce((acc, cat) => {
    if (!acc[cat.type]) acc[cat.type] = [];
    acc[cat.type].push(cat);
    return acc;
  }, {} as Record<string, Category[]>);

  const checkSlugExists = async (slug: string, excludeId?: string): Promise<boolean> => {
    let query = supabase.from('products').select('id').eq('slug', slug);
    if (excludeId) {
      query = query.neq('id', excludeId);
    }
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return !!data;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      // Validate compare_price
      if (formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price)) {
        throw new Error('Compare Price অবশ্যই Selling Price-এর চেয়ে বেশি হতে হবে');
      }

      let slug = formData.slug.trim() || slugOr(formData.name_en, 'product');
      
      // Check if slug exists and make it unique if needed
      const slugExists = slug !== product?.slug && await checkSlugExists(slug, product?.id);
      if (slugExists) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }
      
      const productData = {
        name_en: formData.name_en,
        slug,
        description_en: formData.description_en || null,
        ...descriptionHtmlUpdate(formData.description_html, product?.description_html),
        short_description: formData.short_description.trim() || null,
        price: parseFloat(formData.price),
        compare_price: formData.compare_price ? parseFloat(formData.compare_price) : null,
        cost_price: formData.cost_price ? parseFloat(formData.cost_price) : 0,
        extra_cost: formData.extra_cost ? parseFloat(formData.extra_cost) : 0,
        sku: formData.sku || null,
        video_url: formData.video_url || null,
        is_active: formData.is_active,
        is_featured: formData.is_featured,
        free_shipping: formData.free_shipping,
        brand_id: formData.brand_id || null,
        offer_ends_at: formData.offer_ends_at ? new Date(`${formData.offer_ends_at}:00+06:00`).toISOString() : null,
        warranty_text: formData.warranty_text.trim() || null,
        warranty_terms: formData.warranty_terms.trim() || null,
        faqs: formData.faqs.map((f) => ({ q: f.q.trim(), a: f.a.trim() })).filter((f) => f.q && f.a),
        highlights: formData.highlights.split('\n').map((h) => h.trim()).filter(Boolean).slice(0, 8),
        quantity_tiers: normalizeTiers(formData.quantity_tiers.map((t) => ({ qty: Number(t.qty), price: Number(t.price) })))
          .filter((t) => t.price < (parseFloat(formData.price) || Infinity)) as unknown as Json,
        cross_sell_ids: formData.cross_sell_ids.filter((x) => x !== product?.id).slice(0, 6),
      };

      let productId = product?.id;

      if (product) {
        const { error } = await supabase
          .from('products')
          .update(productData)
          .eq('id', product.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert(productData)
          .select('id')
          .single();
        if (error) throw error;
        productId = data.id;
      }

      if (!productId) throw new Error('Product save returned no ID');
      await saveProductRelations(productId, product, {
        variants: variants.length > 0 ? variants.map(v => ({ size_id: v.sizeId, color_id: v.colorId, stock: v.stock, image_url: v.imageUrl, price: v.price ?? null, compare_price: v.comparePrice ?? null, weight_g: v.weightG ?? null }))
          : [{ size_id: null, color_id: null, stock: parseInt(simpleStock) || 0 }],
        categories: selectedCategories,
        images,
        specs: specs.filter(s => s.spec_key.trim() && s.spec_value.trim()).map((s, sort_order) => ({ spec_key: s.spec_key.trim(), spec_value: s.spec_value.trim(), sort_order })),
      });
      return productId;
    },
    onSuccess: (productId) => {
      // Refetch in the background; the edit page keeps showing the form meanwhile.
      queryClient.invalidateQueries({ queryKey: ['admin-product-detail', productId] });
      savedSnapshot.current = currentSnapshot;
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      queryClient.invalidateQueries({ queryKey: ['product-variants', productId] });
      queryClient.invalidateQueries({ queryKey: ['product-specifications', productId] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: product ? 'Product updated' : 'Product created' });
      logActivity({ action: product ? 'update' : 'create', entityType: 'product', entityId: productId, details: { name: formData.name_en } });
      onSuccess(productId, !product);
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const handleAddImage = () => {
    if (imageUrl) {
      setImages((prev) => [...prev, { url: imageUrl, alt: '' }]);
      setImageUrl('');
    }
  };

  const moveImage = (from: number, to: number) => {
    setImages((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const newImages: { url: string; alt: string }[] = [];

    try {
      for (const file of Array.from(files)) {
        // Validate file type
        if (!file.type.startsWith('image/')) {
          toast({ title: 'Invalid file type', description: `${file.name} is not an image`, variant: 'destructive' });
          continue;
        }

        // Validate file size (5MB max)
        if (file.size > 5 * 1024 * 1024) {
          toast({ title: 'File too large', description: `${file.name} exceeds 5MB limit`, variant: 'destructive' });
          continue;
        }

        const uploadImage = await prepareImageUpload(file, { keepAnimation: true });
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${uploadImage.type.split('/')[1]}`;
        const filePath = `${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('product-images')
          .upload(filePath, uploadImage, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: uploadImage.type });

        if (uploadError) {
          console.error('Upload error:', uploadError);
          toast({ title: 'Upload failed', description: uploadError.message, variant: 'destructive' });
          continue;
        }

        const { data: urlData } = supabase.storage
          .from('product-images')
          .getPublicUrl(filePath);

        newImages.push({ url: urlData.publicUrl, alt: '' });
      }

      if (newImages.length > 0) {
        setImages((prev) => [...prev, ...newImages]);
        toast({ title: 'Images uploaded', description: `${newImages.length} image(s) uploaded successfully` });
      }
    } catch (error) {
      console.error('Error uploading images:', error);
      toast({ title: 'Upload error', description: 'Failed to upload images', variant: 'destructive' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const toggleCategory = (categoryId: string) => {
    setSelectedCategories((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  return (
    <form
      data-form-instance={formInstance}
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-6"
    >
      {variant === 'page' && (
        <div className="-mx-3 border-b px-3 pb-3 sm:-mx-4 sm:px-4 lg:-mx-6 lg:px-6">
          <div className="flex min-h-[3rem] flex-wrap items-center gap-2 sm:gap-3">
            <Button type="button" variant="ghost" size="sm" asChild className="px-2">
              <Link
                to={backTo}
                onClick={(e) => {
                  if (dirty && !window.confirm('সেভ না করা পরিবর্তন আছে। তবুও ফিরে যাবেন?')) e.preventDefault();
                }}
              >
                <ArrowLeft className="h-4 w-4 sm:mr-1" /> <span className="sr-only sm:not-sr-only">Products</span>
              </Link>
            </Button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold sm:text-base">{formData.name_en || (product ? 'Edit product' : 'New product')}</p>
              <p className="text-xs text-muted-foreground">
                {mutation.isPending ? 'Saving…' : dirty ? 'Unsaved changes' : product ? 'All changes saved' : 'Not saved yet'}
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm" title="Active products are visible on the website">
              <Switch
                checked={formData.is_active}
                onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_active: checked }))}
                aria-label="Active on website"
              />
              <Badge variant={formData.is_active ? 'default' : 'secondary'} className="hidden sm:inline-flex">
                {formData.is_active ? 'Active' : 'Draft'}
              </Badge>
            </label>
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {product ? (formData.is_active ? 'Update' : 'Save draft') : (formData.is_active ? 'Publish' : 'Save draft')}
            </Button>
          </div>
        </div>
      )}
      {/* Two columns (owner's choice, design A): what the product is on the left, settings in small cards on the right. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-6">
      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-4" data-section="basics">
        <div className="space-y-2">
          <Label htmlFor="name_en" className="text-sm font-semibold">Product name *</Label>
          <Textarea
            id="name_en"
            rows={2}
            value={formData.name_en}
            onChange={(e) => setFormData((prev) => ({ ...prev, name_en: e.target.value.replace(/\n/g, ' ') }))}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
            className="min-h-[4.5rem] resize-none text-lg font-semibold leading-snug sm:text-xl font-bangla"
            required
          />
          <div className="flex justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-bangla">The full name shows, nothing is cut off</span>
            <span>{formData.name_en.length} characters</span>
          </div>
        </div>
      <div className="space-y-2">
        <Label htmlFor="short_description">Short Description (দামের নিচে দেখাবে, ঐচ্ছিক)</Label>
        <Textarea
          id="short_description"
          rows={3}
          placeholder="যেমন: মজবুত স্টিল ফ্রেম, সহজে ভাঁজ করা যায়..."
          value={formData.short_description}
          onChange={(e) => setFormData((prev) => ({ ...prev, short_description: e.target.value }))}
        />
        <p className="text-xs text-muted-foreground">খালি রাখলে প্রোডাক্ট পেজে কিছুই দেখাবে না</p>
      </div>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-4" data-section="media">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-base font-semibold">Photos & video</h2><span className="text-xs text-muted-foreground font-bangla">First photo is the main one · drag to reorder</span></div>
        
        {/* File Upload */}
        <div className="border-2 border-dashed rounded-lg p-4 hover:border-primary/50 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileUpload}
            className="hidden"
            id="image-upload"
          />
          <label
            htmlFor="image-upload"
            className="flex flex-col items-center justify-center cursor-pointer gap-2"
          >
            {isUploading ? (
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            ) : (
              <Upload className="h-8 w-8 text-muted-foreground" />
            )}
            <span className="text-sm text-muted-foreground">
              {isUploading ? 'Uploading...' : 'Click or drag images here to upload'}
            </span>
            <span className="text-xs text-muted-foreground">Max 5MB per image • JPG, PNG, WebP</span>
          </label>
        </div>

        {/* Media Library + URL Input */}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setMediaLibraryOpen(true)}
          >
            <FolderOpen className="h-4 w-4 mr-1" />
            Media Library
          </Button>
          <Input
            placeholder="Or add image URL"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="flex-1"
          />
          <Button type="button" onClick={handleAddImage} size="icon" disabled={!imageUrl}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        <MediaLibraryModal
          open={mediaLibraryOpen}
          onOpenChange={setMediaLibraryOpen}
          multiple
          defaultBucket="product-images"
          onSelect={(urls) => {
            setImages((prev) => [...prev, ...urls.map((url) => ({ url, alt: '' }))]);
          }}
        />

        {/* Image order: the first photo is the main one (product page, cards, cart, ads). Drag a photo, use the
            arrows, or "Set as main" to change the order; it is saved with the product. */}
        {images.length > 0 && (
          <>
            <p className="text-xs text-muted-foreground">প্রথম ছবিটাই মূল ছবি। টেনে সরান, তীর দিয়ে আগে-পিছে করুন, বা ★ দিয়ে মূল ছবি করুন। তারপর Update চাপুন।</p>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6" data-image-order>
              {images.map((img, idx) => (
                <div
                  key={`${img.url}-${idx}`}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(idx)); }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDrop={(e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from)) moveImage(from, idx); }}
                  className={`group relative overflow-hidden rounded-lg border-2 bg-muted ${idx === 0 ? 'border-primary' : 'border-border'}`}
                  data-image-index={idx}
                >
                  <div className="aspect-square cursor-grab active:cursor-grabbing">
                    <img src={adminThumbUrl(img.url, 160)} alt={img.alt || `Product image ${idx + 1}`} decoding="async" draggable={false} className="h-full w-full object-cover" />
                  </div>
                  <GripVertical className="absolute left-1 top-1 h-4 w-4 rounded bg-background/80 text-muted-foreground" aria-hidden />
                  {idx === 0 ? (
                    <span className="absolute bottom-9 left-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">Main</span>
                  ) : null}
                  <Button type="button" variant="destructive" size="icon" className="absolute right-1 top-1 h-6 w-6" aria-label={`Remove image ${idx + 1}`} onClick={() => handleRemoveImage(idx)}>
                    <X className="h-3 w-3" />
                  </Button>
                  <div className="flex items-center justify-between gap-1 border-t bg-background p-1">
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move image ${idx + 1} earlier`} disabled={idx === 0} onClick={() => moveImage(idx, idx - 1)}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Set image ${idx + 1} as main`} title="Set as main" disabled={idx === 0} onClick={() => moveImage(idx, 0)}>
                      <Star className={`h-4 w-4 ${idx === 0 ? 'fill-primary text-primary' : ''}`} />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move image ${idx + 1} later`} disabled={idx === images.length - 1} onClick={() => moveImage(idx, idx + 1)}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {images.length === 0 && (
          <div className="flex items-center justify-center p-8 border rounded-lg bg-muted/50">
            <div className="text-center text-muted-foreground">
              <ImageIcon className="h-8 w-8 mx-auto mb-2" />
              <p className="text-sm">No images added yet</p>
            </div>
          </div>
        )}
      <div className="space-y-2">
        <Label htmlFor="video_url">Video URL (Optional)</Label>
        <Input
          id="video_url"
          placeholder="YouTube, Vimeo, or direct video URL"
          value={formData.video_url}
          onChange={(e) => setFormData((prev) => ({ ...prev, video_url: e.target.value }))}
        />
        <p className="text-xs text-muted-foreground">Supports: YouTube, Vimeo, or direct MP4/WebM URLs</p>
      </div>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-4" data-section="price">
        <h2 className="text-base font-semibold">Pricing</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-2">
            <Label htmlFor="cost_price">Cost Price (ক্রয় মূল্য) ৳</Label>
            <Input
              id="cost_price"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={formData.cost_price}
              onChange={(e) => setFormData((prev) => ({ ...prev, cost_price: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="extra_cost">Packaging & other ৳</Label>
            <Input
              id="extra_cost"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={formData.extra_cost}
              onChange={(e) => setFormData((prev) => ({ ...prev, extra_cost: e.target.value }))}
            />
            <p className="text-xs text-muted-foreground">Per piece, if not already in cost price</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="price">Selling Price (বিক্রয় মূল্য) ৳ *</Label>
            <Input
              id="price"
              type="number"
              min="0"
              step="0.01"
              value={formData.price}
              onChange={(e) => setFormData((prev) => ({ ...prev, price: e.target.value }))}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="compare_price">Compare Price ৳</Label>
            <Input
              id="compare_price"
              type="number"
              min="0"
              step="0.01"
              value={formData.compare_price}
              onChange={(e) => setFormData((prev) => ({ ...prev, compare_price: e.target.value }))}
              className={formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price) ? 'border-destructive' : ''}
            />
            {formData.compare_price && formData.price && parseFloat(formData.compare_price) <= parseFloat(formData.price) && (
              <p className="text-xs text-destructive">Compare Price অবশ্যই Selling Price-এর চেয়ে বেশি হতে হবে</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Profit Margin</Label>
            <div className={`p-2 rounded-lg border text-center ${profitAmount >= 0 ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
              <div className="text-lg font-bold">৳{profitAmount.toFixed(0)}</div>
              <div className="text-xs">({profitMargin.toFixed(1)}%)</div>
            </div>
          </div>
        </div>
      <QuantityTiersEditor tiers={formData.quantity_tiers} basePrice={parseFloat(formData.price) || 0}
          onChange={(update) => setFormData((prev) => ({ ...prev, quantity_tiers: update(prev.quantity_tiers) }))} />
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-3" data-section="description">
      <div className="space-y-2">
        <Label>Description</Label>
        <Suspense fallback={<div className="flex h-40 items-center justify-center rounded-md border"><Loader2 className="h-5 w-5 animate-spin" /></div>}>
          <ProductDescriptionEditor
            value={product?.description_html}
            legacyHtml={product?.description_en}
            productId={product?.id ?? null}
            onChange={(html) => setFormData((prev) => ({ ...prev, description_html: html }))}
          />
        </Suspense>
      </div>
      </section>

      {variants.length > 0 && (
        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-3" data-section="variants">
          <h2 className="text-base font-semibold">Variants & stock</h2>
          <VariantMatrix variants={variants} onChange={setVariants} />
        </section>
      )}

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 divide-y !py-1" data-section="more">
        <Fold title="Key benefits" meta={formData.highlights.trim() ? `${formData.highlights.split('\n').filter((l) => l.trim()).length} added` : 'empty'}>
        <div className="space-y-1.5">
          <Label htmlFor="highlights">Key benefits (one per line)</Label>
          <Textarea id="highlights" rows={5} maxLength={1200} value={formData.highlights}
            placeholder={'যেমন:\n১০০% স্টেইনলেস স্টিল, মরিচা ধরে না\n৪ লেয়ার, মোট প্রায় ১৬ জোড়া জুতা'}
            onChange={(e) => setFormData((prev) => ({ ...prev, highlights: e.target.value }))} />
          <p className="text-xs text-muted-foreground font-bangla">প্রতি লাইনে একটি সুবিধা (সর্বোচ্চ ৮টি)। দাম আর ভরসার লাইনের ঠিক নিচে দেখাবে। শুধু সত্যি তথ্য লিখুন।</p>
        </div>
        </Fold>
        <Fold title="Warranty & offer timer" meta={formData.warranty_text || formData.offer_ends_at ? 'set' : 'not set'}>
        <div className="space-y-1.5">
          <Label htmlFor="offer_ends_at">Offer ends (optional)</Label>
          <Input id="offer_ends_at" type="datetime-local" value={formData.offer_ends_at}
            onChange={(e) => setFormData((prev) => ({ ...prev, offer_ends_at: e.target.value }))} className="max-w-xs" />
          <p className="text-xs text-muted-foreground font-bangla">সময় দিলে পেজে "অফার শেষ হবে" কাউন্টডাউন দেখাবে। না দিলে "লিমিটেড অফার" লেখা দেখাবে না।</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="warranty_text">Warranty (one line)</Label>
          <Input id="warranty_text" maxLength={200} value={formData.warranty_text} placeholder="যেমন: স্টিলে মরিচা ধরলে লাইফটাইম গ্যারান্টি"
            onChange={(e) => setFormData((prev) => ({ ...prev, warranty_text: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="warranty_terms">Warranty conditions</Label>
          <Textarea id="warranty_terms" rows={2} maxLength={1000} value={formData.warranty_terms} placeholder="যেমন: ঘরের ভিতরে স্বাভাবিক ব্যবহারে প্রযোজ্য; নোনা পানি বা বাইরে রাখলে প্রযোজ্য নয়"
            onChange={(e) => setFormData((prev) => ({ ...prev, warranty_terms: e.target.value }))} />
        </div>
        </Fold>
        <Fold title="FAQ" meta={formData.faqs.length ? `${formData.faqs.length} added` : 'empty'}>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Questions & answers (FAQ)</Label>
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs"
              onClick={() => setFormData((prev) => ({ ...prev, faqs: [...prev.faqs, { q: '', a: '' }] }))}>
              <Plus className="mr-1 h-3 w-3" />Add question
            </Button>
          </div>
          {formData.faqs.length === 0 && <p className="text-xs text-muted-foreground font-bangla">যেমন: কত জোড়া জুতা রাখা যায়? জোড়া লাগাতে হয়?</p>}
          {formData.faqs.map((f, i) => (
            <div key={i} className="space-y-1.5 rounded-md border bg-muted/30 p-2">
              <div className="flex gap-2">
                <Input value={f.q} placeholder="প্রশ্ন" maxLength={200} aria-label={`Question ${i + 1}`}
                  onChange={(e) => setFormData((prev) => ({ ...prev, faqs: prev.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) }))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`}
                  onClick={() => setFormData((prev) => ({ ...prev, faqs: prev.faqs.filter((_, j) => j !== i) }))}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <Textarea value={f.a} rows={2} placeholder="উত্তর" maxLength={1000} aria-label={`Answer ${i + 1}`}
                onChange={(e) => setFormData((prev) => ({ ...prev, faqs: prev.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) }))} />
            </div>
          ))}
        </div>
        </Fold>
        <Fold title="Specifications" meta={specs.length ? `${specs.length} added` : 'empty'}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground font-bangla">e.g. material, size, weight</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSpecs([...specs, { spec_key: '', spec_value: '' }])}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Spec
          </Button>
        </div>
        {specs.length > 0 ? (
          <div className="space-y-2">
            {specs.map((spec, idx) => (
              <div key={idx} className="flex gap-2 items-center">
                <Input
                  placeholder="Key (e.g., RAM, Display)"
                  value={spec.spec_key}
                  onChange={(e) => {
                    const updated = [...specs];
                    updated[idx] = { ...updated[idx], spec_key: e.target.value };
                    setSpecs(updated);
                  }}
                  className="flex-1"
                />
                <Input
                  placeholder="Value (e.g., 8GB, 6.7 inch OLED)"
                  value={spec.spec_value}
                  onChange={(e) => {
                    const updated = [...specs];
                    updated[idx] = { ...updated[idx], spec_value: e.target.value };
                    setSpecs(updated);
                  }}
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setSpecs(specs.filter((_, i) => i !== idx))}
                  className="shrink-0"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground border rounded-lg p-4 text-center">
            No specifications added. Click "Add Spec" to add product specifications like RAM, Display, Battery, etc.
          </p>
        )}
      </div>
        </Fold>
      </section>

      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {product ? 'Update Product' : 'Create Product'}
        </Button>
      </div>
      </div>

      <aside className="min-w-0 space-y-6">
        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-3" data-section="status">
          <h2 className="text-base font-semibold">Status</h2>
          <label className="flex items-center justify-between gap-3 text-sm" htmlFor="is_active">
            <span>Visible on site (Active)</span>
            <Switch id="is_active" checked={formData.is_active} onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_active: checked }))} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm" htmlFor="is_featured">
            <span>Featured</span>
            <Switch id="is_featured" checked={formData.is_featured} onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, is_featured: checked }))} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm" htmlFor="free_shipping">
            <span className="font-bangla">Free delivery (inside & outside Dhaka)</span>
            <Switch id="free_shipping" checked={formData.free_shipping} onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, free_shipping: checked }))} />
          </label>
        </section>

        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-3" data-section="stock">
          <h2 className="text-base font-semibold">Stock</h2>
          {variants.length === 0 ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="simple_stock">Stock quantity</Label>
                <Input id="simple_stock" type="number" min="0" value={simpleStock} onChange={(e) => setSimpleStock(e.target.value)} placeholder="0" />
              </div>
              <Button type="button" variant="outline" size="sm" className="w-full border-dashed"
                onClick={() => setVariants([{ sizeId: null, sizeName: null, colorId: null, colorName: null, colorHex: null, stock: 0, imageUrl: null }])}>
                <Plus className="mr-1 h-4 w-4" />Add sizes / colors
              </Button>
            </>
          ) : (
            <p className="text-sm font-bangla">Total stock: <span className="font-semibold">{variants.reduce((n, v) => n + (Number(v.stock) || 0), 0)}</span> · {variants.length} variants (edit them on the left)</p>
          )}
        </section>

        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-5" data-section="organize">
          <h2 className="text-base font-semibold">Categories & brand</h2>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label>Categories</Label>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowQuickCategory(true)}>
            <Plus className="h-3 w-3 mr-1" /> Quick Add
          </Button>
        </div>
        {categoriesByType &&
          Object.entries(categoriesByType).map(([type, cats]) => (
            <div key={type} className="space-y-2">
              <Label className="text-sm text-muted-foreground capitalize">{type.replace('_', ' ')}</Label>
              <div className="flex flex-wrap gap-2">
                {cats.map((cat) => (
                  <Button
                    key={cat.id}
                    type="button"
                    variant={selectedCategories.includes(cat.id) ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => toggleCategory(cat.id)}
                  >
                    {cat.name_en}
                  </Button>
                ))}
              </div>
            </div>
          ))}

        {/* Quick Add Category Dialog */}
        <Dialog open={showQuickCategory} onOpenChange={setShowQuickCategory}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Quick Add Category</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Category Name *</Label>
                <Input value={quickCatName} onChange={(e) => setQuickCatName(e.target.value)} placeholder="e.g., Shoes" />
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={quickCatType} onValueChange={setQuickCatType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product_type">Product Type</SelectItem>
                    <SelectItem value="gender">Gender</SelectItem>
                    <SelectItem value="season">Season</SelectItem>
                    <SelectItem value="occasion">Occasion</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowQuickCategory(false); setQuickCatName(''); }}>Cancel</Button>
              <Button disabled={!quickCatName} onClick={async () => {
                const slug = slugOr(quickCatName, 'category');
                try {
                  const { data, error } = await supabase.from('categories').insert({
                    name_en: quickCatName, slug, type: quickCatType, is_active: true, sort_order: 0,
                  }).select().single();
                  if (error) throw error;
                  setSelectedCategories(prev => [...prev, data.id]);
                  queryClient.invalidateQueries({ queryKey: ['categories-all'] });
                  toast({ title: 'Category created' });
                  setShowQuickCategory(false);
                  setQuickCatName('');
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                }
              }}>
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Brand</Label>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowQuickBrand(true)}>
            <Plus className="h-3 w-3 mr-1" /> Quick Add
          </Button>
        </div>
        <Select
          value={formData.brand_id}
          onValueChange={(value) => setFormData((prev) => ({ ...prev, brand_id: value === 'none' ? '' : value }))}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select brand (optional)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No Brand</SelectItem>
            {activeBrands?.map((brand) => (
              <SelectItem key={brand.id} value={brand.id}>
                {brand.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Quick Add Brand Dialog */}
        <Dialog open={showQuickBrand} onOpenChange={setShowQuickBrand}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Quick Add Brand</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Brand Name *</Label>
                <Input value={quickBrandName} onChange={(e) => setQuickBrandName(e.target.value)} placeholder="e.g., Nike" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowQuickBrand(false); setQuickBrandName(''); }}>Cancel</Button>
              <Button disabled={!quickBrandName || createBrand.isPending} onClick={async () => {
                const slug = slugOr(quickBrandName, 'brand');
                try {
                  const result = await createBrand.mutateAsync({ name: quickBrandName, slug, logo_url: null, is_active: true, sort_order: 0 });
                  setFormData(prev => ({ ...prev, brand_id: result.id }));
                  toast({ title: 'Brand created' });
                  setShowQuickBrand(false);
                  setQuickBrandName('');
                } catch (err: any) {
                  toast({ title: 'Error', description: err.message, variant: 'destructive' });
                }
              }}>
                {createBrand.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
        </section>

        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" data-section="cross-sell">
        <CrossSellPicker selected={formData.cross_sell_ids} excludeId={product?.id}
          onChange={(update) => setFormData((prev) => ({ ...prev, cross_sell_ids: update(prev.cross_sell_ids) }))} />
        </section>

        <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 space-y-3" data-section="seo">
          <h2 className="text-base font-semibold">Link & Google preview</h2>
          <div className="space-y-0.5 rounded-lg border bg-muted/30 p-3">
            <p className="truncate text-xs text-green-700">{typeof window !== 'undefined' ? window.location.host : ''}/product/{formData.slug || slugify(formData.name_en) || '…'}</p>
            <p className="line-clamp-2 text-base leading-snug text-[#1a0dab] font-bangla">{formData.name_en || 'Product name'}</p>
            <p className="line-clamp-2 text-xs text-muted-foreground font-bangla">{formData.short_description || formData.highlights.split('\n').find((l) => l.trim()) || 'Add a short description to show it here.'}</p>
          </div>
        <div className="space-y-2">
          <Label htmlFor="slug">Slug</Label>
          <Input
            id="slug"
            value={formData.slug}
            onChange={(e) => setFormData((prev) => ({ ...prev, slug: e.target.value }))}
            placeholder="auto-generated-from-name"
          />
          {(formData.name_en || formData.slug) && (
            <p className="text-xs text-muted-foreground">
              Slug: <span className="font-medium text-foreground">{formData.slug || slugify(formData.name_en) || 'সেভ করলে নিজে তৈরি হবে'}</span>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="sku">SKU</Label>
          <Input
            id="sku"
            value={formData.sku}
            onChange={(e) => setFormData((prev) => ({ ...prev, sku: e.target.value }))}
          />
        </div>
        </section>
      </aside>
      </div>

    </form>
  );
};

export default ProductForm;
