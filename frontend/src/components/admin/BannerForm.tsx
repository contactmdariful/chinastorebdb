import { useState, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Upload, X, Loader2, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import type { Banner } from '@/types/database';
import MediaLibraryModal from './MediaLibraryModal';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BANNER_PLACEMENTS, HERO_PLACEMENT } from '@/lib/homepageSections';

interface BannerFormProps {
  banner: Banner | null;
  onSuccess: () => void;
  onCancel: () => void;
}

const BannerForm = ({ banner, onSuccess, onCancel }: BannerFormProps) => {
  const [titleEn, setTitleEn] = useState(banner?.title_en || '');
  const [subtitleEn, setSubtitleEn] = useState(banner?.subtitle_en || '');
  const [linkUrl, setLinkUrl] = useState(banner?.link_url || '');
  const [placement, setPlacement] = useState(banner?.placement || HERO_PLACEMENT);
  const [isActive, setIsActive] = useState(banner?.is_active ?? true);
  const [sortOrder, setSortOrder] = useState(banner?.sort_order ?? 0);
  const [imageUrl, setImageUrl] = useState(banner?.image_url || '');
  const [mobileImageUrl, setMobileImageUrl] = useState(banner?.mobile_image_url || '');
  const [mobileTarget, setMobileTarget] = useState(false);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!imageUrl) {
        throw new Error('Please upload a banner image');
      }

      const bannerData = {
        title_en: titleEn || null,
        subtitle_en: subtitleEn || null,
        link_url: linkUrl || null,
        image_url: imageUrl,
        mobile_image_url: mobileImageUrl || null,
        placement,
        is_active: isActive,
        sort_order: sortOrder,
      };

      if (banner) {
        const { error } = await supabase
          .from('banners')
          .update(bannerData)
          .eq('id', banner.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('banners')
          .insert(bannerData);

        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(banner ? 'Banner updated' : 'Banner created');
      onSuccess();
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save banner');
    },
  });

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'desktop' | 'mobile' = 'desktop') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be less than 5MB');
      return;
    }

    setUploading(true);

    try {
      const uploadImage = await prepareImageUpload(file);
      const fileName = `banners/${Date.now()}-${Math.random().toString(36).substring(7)}.webp`;

      const { error: uploadError } = await supabase.storage
        .from('branding')
        .upload(fileName, uploadImage, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('branding')
        .getPublicUrl(fileName);

      if (target === 'mobile') setMobileImageUrl(publicUrl); else setImageUrl(publicUrl);
      toast.success('Image uploaded');
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveImage = () => {
    setImageUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Image Upload */}
      <div className="space-y-2">
        <Label>Banner Image *</Label>
        {imageUrl ? (
          <div className="relative">
            <img
              src={imageUrl}
              alt="Banner preview"
              className="w-full h-48 object-cover rounded-lg border"
            />
            <Button
              type="button"
              variant="destructive"
              size="icon"
              className="absolute top-2 right-2"
              onClick={handleRemoveImage}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <div
              className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Uploading...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="h-8 w-8 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">
                    Click to upload banner image
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Desktop: 1600×600 px (8:3) — the whole image is shown, nothing is cut. Max 5MB
                  </span>
                </div>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setMediaLibraryOpen(true)}
            >
              <FolderOpen className="h-4 w-4 mr-1" />
              Choose from Media Library
            </Button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />
        <MediaLibraryModal
          open={mediaLibraryOpen}
          onOpenChange={setMediaLibraryOpen}
          defaultBucket="branding"
          onSelect={(urls) => {
            if (urls[0]) { if (mobileTarget) setMobileImageUrl(urls[0]); else setImageUrl(urls[0]); }
            setMobileTarget(false);
          }}
        />
      </div>

      {/* Phone image (optional) */}
      <div className="space-y-2">
        <Label>Phone image (optional)</Label>
        <p className="text-xs text-muted-foreground">Phones show this instead of the desktop image. 1080×810 px (4:3). Without it, phones show the desktop image in full (smaller).</p>
        {mobileImageUrl ? (
          <div className="relative w-48">
            <img src={mobileImageUrl} alt="Phone banner preview" className="aspect-[4/3] w-48 rounded-lg border object-cover" />
            <Button type="button" variant="destructive" size="icon" className="absolute right-1 top-1 h-7 w-7" aria-label="Remove phone image" onClick={() => setMobileImageUrl('')}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={uploading} onClick={() => mobileInputRef.current?.click()}>
              {uploading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Upload phone image
            </Button>
            <Button type="button" variant="outline" onClick={() => { setMobileTarget(true); setMediaLibraryOpen(true); }}>
              <FolderOpen className="mr-1 h-4 w-4" />Media Library
            </Button>
          </div>
        )}
        <input ref={mobileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'mobile')} />
      </div>

      {/* Title */}
      <div className="space-y-2">
        <Label htmlFor="titleEn">Title (not shown on the banner; used as the image description for Google and screen readers)</Label>
        <Input
          id="titleEn"
          value={titleEn}
          onChange={(e) => setTitleEn(e.target.value)}
          placeholder="Summer Collection"
        />
      </div>

      {/* Subtitle */}
      <div className="space-y-2">
        <Label htmlFor="subtitleEn">Note (not shown on the banner)</Label>
        <Input
          id="subtitleEn"
          value={subtitleEn}
          onChange={(e) => setSubtitleEn(e.target.value)}
          placeholder="Up to 50% off"
        />
      </div>

      <div className="space-y-2">
        <Label>Where it shows</Label>
        <Select value={placement} onValueChange={setPlacement}>
          <SelectTrigger aria-label="Banner placement"><SelectValue /></SelectTrigger>
          <SelectContent>
            {BANNER_PLACEMENTS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Banner rows are added in Content → Homepage (“Add a row”) and show the banners with the same placement.</p>
      </div>

      {/* Link and Sort Order */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="linkUrl">Link URL (tap on the banner opens it)</Label>
          <Input
            id="linkUrl"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="/shop?category=summer"
          />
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

      {/* Active Toggle */}
      <div className="flex items-center gap-3">
        <Switch
          id="isActive"
          checked={isActive}
          onCheckedChange={setIsActive}
        />
        <Label htmlFor="isActive">Active</Label>
      </div>

      {/* Actions */}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saveMutation.isPending || uploading}>
          {saveMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Saving...
            </>
          ) : (
            banner ? 'Update Banner' : 'Create Banner'
          )}
        </Button>
      </div>
    </form>
  );
};

export default BannerForm;
