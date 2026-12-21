import { useState, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, Upload, X, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { Category, CategoryType } from '@/types/database';

interface CategoryFormProps {
  category: Category | null;
  defaultType: CategoryType;
  onSuccess: () => void;
  onCancel: () => void;
}

const categoryTypes: { value: CategoryType; label: string }[] = [
  { value: 'product_type', label: 'Product Type' },
];

const CategoryForm = ({ category, defaultType, onSuccess, onCancel }: CategoryFormProps) => {
  const [nameEn, setNameEn] = useState(category?.name_en || '');
  const [slug, setSlug] = useState(category?.slug || '');
  const [type, setType] = useState<CategoryType>(category?.type as CategoryType || defaultType);
  const [sortOrder, setSortOrder] = useState(category?.sort_order ?? 0);
  const [isActive, setIsActive] = useState(category?.is_active ?? true);
  const [parentId, setParentId] = useState<string | null>(category?.parent_id || null);
  const [imageUrl, setImageUrl] = useState<string>(category?.image_url || '');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch parent categories (those without a parent)
  const { data: parentCategories = [] } = useQuery({
    queryKey: ['parent-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name_en')
        .is('parent_id', null)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      // Exclude self when editing
      return (data || []).filter(c => c.id !== category?.id);
    },
  });

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  };

  const handleNameEnChange = (value: string) => {
    setNameEn(value);
    if (!category) {
      setSlug(generateSlug(value));
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be less than 5MB');
      return;
    }

    setUploading(true);
    try {
      const uploadImage = await prepareImageUpload(file);
      const fileName = `categories/${Date.now()}-${Math.random().toString(36).substring(2)}.webp`;
      
      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(fileName, uploadImage, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('product-images')
        .getPublicUrl(fileName);

      setImageUrl(publicUrl);
      toast.success('Image uploaded');
    } catch (error: any) {
      toast.error(error.message || 'Failed to upload image');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!nameEn.trim()) throw new Error('Please fill in the category name');
      if (!slug.trim()) throw new Error('Slug is required');

      const categoryData = {
        name_en: nameEn.trim(),
        slug: slug.trim(),
        type,
        sort_order: sortOrder,
        is_active: isActive,
        parent_id: parentId || null,
        image_url: imageUrl || null,
      };

      if (category) {
        const { error } = await supabase
          .from('categories')
          .update(categoryData)
          .eq('id', category.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('categories')
          .insert(categoryData);
        if (error) {
          if (error.code === '23505') throw new Error('A category with this slug already exists');
          throw error;
        }
      }
    },
    onSuccess: () => {
      toast.success(category ? 'Category updated' : 'Category created');
      onSuccess();
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save category');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="type">Category Type</Label>
        <Select value={type} onValueChange={(v) => setType(v as CategoryType)}>
          <SelectTrigger>
            <SelectValue placeholder="Select type" />
          </SelectTrigger>
          <SelectContent>
            {categoryTypes.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="parentId">Parent Category</Label>
        <Select value={parentId || 'none'} onValueChange={(v) => setParentId(v === 'none' ? null : v)}>
          <SelectTrigger>
            <SelectValue placeholder="None (Top Level)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None (Top Level)</SelectItem>
            {parentCategories.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name_en}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Category Image Upload */}
      <div className="space-y-2">
        <Label>Category Image</Label>
        {imageUrl ? (
          <div className="relative w-32 h-24 rounded-lg overflow-hidden border border-border group">
            <img src={imageUrl} alt="Category" className="w-full h-full object-cover" />
            <button
              type="button"
              onClick={() => setImageUrl('')}
              className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="w-32 h-24 rounded-lg border-2 border-dashed border-muted-foreground/30 hover:border-primary/50 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : (
              <>
                <ImageIcon className="h-5 w-5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Upload</span>
              </>
            )}
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageUpload}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="nameEn">Name *</Label>
        <Input
          id="nameEn"
          value={nameEn}
          onChange={(e) => handleNameEnChange(e.target.value)}
          placeholder="T-Shirts"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="slug">Slug *</Label>
          <Input
            id="slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="t-shirts"
            required
          />
          <p className="text-xs text-muted-foreground">
            URL-friendly identifier (auto-generated from name)
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="sortOrder">Sort Order</Label>
          <Input
            id="sortOrder"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(parseInt(e.target.value) || 0)}
            min={0}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Switch id="isActive" checked={isActive} onCheckedChange={setIsActive} />
        <Label htmlFor="isActive">Active</Label>
      </div>

      <div className="flex justify-end gap-3 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saveMutation.isPending}>
          {saveMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : (
            category ? 'Update Category' : 'Create Category'
          )}
        </Button>
      </div>
    </form>
  );
};

export default CategoryForm;
