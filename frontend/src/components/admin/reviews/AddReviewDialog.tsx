import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { announceStorefrontChange } from '@/lib/storefrontRevision';

const empty = { product_id: '', customer_name: '', district: '', rating: '5', review_text: '', image_url: '' };

/** Admin adds a buyer's review (name, district, photo, text). Published right away (approved). */
export default function AddReviewDialog() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const { data: products = [] } = useQuery({
    queryKey: ['admin-review-products'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id, name_en').order('name_en');
      if (error) throw error;
      return data as { id: string; name_en: string }[];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('product_reviews').insert({
        product_id: form.product_id,
        customer_name: form.customer_name.trim(),
        district: form.district.trim() || null,
        rating: Number(form.rating),
        review_text: form.review_text.trim() || null,
        image_url: form.image_url || null,
        is_approved: true,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Review added');
      qc.invalidateQueries({ queryKey: ['admin-reviews'] });
      qc.invalidateQueries({ queryKey: ['admin-reviews-stats'] });
      announceStorefrontChange();
      setForm(empty);
      setOpen(false);
    },
    onError: (e: Error) => toast.error(`Could not add the review: ${e.message}`),
  });

  const upload = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) { toast.error('Photo is larger than 8 MB'); return; }
    setUploading(true);
    try {
      const image = await prepareImageUpload(file);
      const path = `reviews/${Date.now()}-${Math.random().toString(36).slice(2)}.webp`;
      const { error } = await supabase.storage.from('product-images').upload(path, image, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });
      if (error) throw error;
      setForm((f) => ({ ...f, image_url: supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl }));
    } catch (e) {
      toast.error(`Upload failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const valid = form.product_id && form.customer_name.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4" />Add review</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-24px)] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Add a buyer's review</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Product *</Label>
            <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
              <SelectTrigger aria-label="Product"><SelectValue placeholder="Choose a product" /></SelectTrigger>
              <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rv-name">Buyer name *</Label>
              <Input id="rv-name" maxLength={200} value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rv-district">District</Label>
              <Input id="rv-district" maxLength={100} placeholder="যেমন: গাজীপুর" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Rating</Label>
            <Select value={form.rating} onValueChange={(v) => setForm({ ...form, rating: v })}>
              <SelectTrigger aria-label="Rating" className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{[5, 4, 3, 2, 1].map((n) => <SelectItem key={n} value={String(n)}>{'★'.repeat(n)} ({n})</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rv-text">Review</Label>
            <Textarea id="rv-text" rows={3} maxLength={2000} value={form.review_text} onChange={(e) => setForm({ ...form, review_text: e.target.value })} />
            <p className="text-xs text-muted-foreground font-bangla">ক্রেতা যা বলেছেন শুধু সেটাই লিখুন।</p>
          </div>
          <div className="space-y-1.5">
            <Label>Photo from the buyer</Label>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
            {form.image_url ? (
              <div className="relative inline-block">
                <img src={getOptimizedImageUrl(form.image_url, 240)} alt="Review photo" className="h-28 w-28 rounded-lg border object-cover" />
                <Button type="button" size="icon" variant="secondary" aria-label="Remove photo" className="absolute -right-2 -top-2 h-7 w-7 rounded-full" onClick={() => setForm({ ...form, image_url: '' })}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}Upload photo
              </Button>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!valid || save.isPending || uploading} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Publish review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
