import { useState, useRef } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, Upload, Loader2, Check, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';

const BUCKETS = [
  { id: 'product-images', label: 'Products' },
  { id: 'branding', label: 'Branding' },
] as const;

type BucketId = (typeof BUCKETS)[number]['id'];

interface MediaLibraryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (urls: string[]) => void;
  multiple?: boolean;
  defaultBucket?: BucketId;
}

interface MediaFile {
  name: string;
  url: string;
  size: number;
  createdAt: string;
  bucket: string;
}

const useMediaFiles = (bucket: BucketId) => {
  return useQuery({
    queryKey: ['media-library', bucket],
    queryFn: async (): Promise<MediaFile[]> => {
      const { data, error } = await supabase.storage
        .from(bucket)
        .list('', { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });

      if (error) throw error;

      return (data || [])
        .filter((f) => f.name && !f.name.startsWith('.'))
        .map((f) => {
          const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(f.name);
          return {
            name: f.name,
            url: urlData.publicUrl,
            size: f.metadata?.size ?? 0,
            createdAt: f.created_at ?? '',
            bucket,
          };
        });
    },
  });
};

const formatSize = (bytes: number) => {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const MediaLibraryModal = ({
  open,
  onOpenChange,
  onSelect,
  multiple = false,
  defaultBucket = 'product-images',
}: MediaLibraryModalProps) => {
  const [activeBucket, setActiveBucket] = useState<BucketId>(defaultBucket);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const { data: files = [], isLoading } = useMediaFiles(activeBucket);

  const filtered = search
    ? files.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
    : files;

  const toggleSelect = (url: string) => {
    if (multiple) {
      setSelected((prev) =>
        prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]
      );
    } else {
      setSelected((prev) => (prev[0] === url ? [] : [url]));
    }
  };

  const handleConfirm = () => {
    if (selected.length > 0) {
      onSelect(selected);
      setSelected([]);
      onOpenChange(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setUploading(true);
    let uploadedCount = 0;

    try {
      for (const file of Array.from(fileList)) {
        if (!file.type.startsWith('image/')) continue;
        if (file.size > 5 * 1024 * 1024) {
          toast.error(`${file.name} exceeds 5MB`);
          continue;
        }

        const uploadImage = await prepareImageUpload(file, { keepAnimation: true });
        const name = `${Date.now()}-${Math.random().toString(36).substring(2)}.${uploadImage.type.split('/')[1]}`;

        const { error } = await supabase.storage.from(activeBucket).upload(name, uploadImage, {
          cacheControl: PUBLIC_IMAGE_CACHE_CONTROL,
          contentType: uploadImage.type,
        });
        if (error) {
          toast.error(`Failed: ${file.name}`);
          continue;
        }
        uploadedCount++;
      }

      if (uploadedCount > 0) {
        toast.success(`${uploadedCount} file(s) uploaded`);
        queryClient.invalidateQueries({ queryKey: ['media-library', activeBucket] });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to prepare image');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenChange = (val: boolean) => {
    if (!val) setSelected([]);
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92dvh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Media Library</DialogTitle>
          <DialogDescription>Browse and select from previously uploaded images.</DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeBucket}
          onValueChange={(v) => {
            setActiveBucket(v as BucketId);
            setSearch('');
            setSelected([]);
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <TabsList>
              {BUCKETS.map((b) => (
                <TabsTrigger key={b.id} value={b.id}>
                  {b.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search files..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 mr-1" />
              )}
              Upload
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleUpload}
              className="hidden"
            />
          </div>

          {BUCKETS.map((b) => (
            <TabsContent key={b.id} value={b.id} className="mt-3">
              <ScrollArea className="h-[400px] max-h-[calc(92dvh-17rem)] min-h-[140px]">
                {isLoading ? (
                  <div className="flex items-center justify-center h-40">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                    <ImageIcon className="h-10 w-10 mb-2" />
                    <p className="text-sm">No images found</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 pr-3">
                    {filtered.map((file) => {
                      const isSelected = selected.includes(file.url);
                      return (
                        <button
                          key={file.name}
                          type="button"
                          onClick={() => toggleSelect(file.url)}
                          className={cn(
                            'relative aspect-square rounded-md overflow-hidden border-2 transition-all hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-ring',
                            isSelected
                              ? 'border-primary ring-2 ring-primary/30'
                              : 'border-transparent hover:border-muted-foreground/30'
                          )}
                        >
                          <img
                            src={adminThumbUrl(file.url, 160)}
                            alt={file.name}
                            decoding="async"
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                          {isSelected && (
                            <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                              <div className="bg-primary text-primary-foreground rounded-full p-1">
                                <Check className="h-4 w-4" />
                              </div>
                            </div>
                          )}
                          <div className="absolute bottom-0 inset-x-0 bg-background/80 backdrop-blur-sm px-1 py-0.5">
                            <p className="text-[10px] truncate text-foreground">{file.name}</p>
                            <p className="text-[9px] text-muted-foreground">{formatSize(file.size)}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </TabsContent>
          ))}
        </Tabs>

        <DialogFooter className="gap-2 shrink-0">
          <span className="text-sm text-muted-foreground mr-auto">
            {selected.length} selected
          </span>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={selected.length === 0}>
            Select {selected.length > 0 && `(${selected.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default MediaLibraryModal;
