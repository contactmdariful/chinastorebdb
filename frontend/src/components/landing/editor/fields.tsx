import { useRef, useState } from 'react';
import { ImageIcon, Loader2, Search, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import MediaLibraryModal from '@/components/admin/MediaLibraryModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { LP_ICONS, LP_ICON_NAMES } from '@/lib/lp/icons';
import { tokenColor } from '../v2/Render';
import type { LandingTheme } from '@/lib/lp/model';

export const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1"><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>
);

export function ImageField({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [lib, setLib] = useState(false);
  const isToken = /^\{img\d\}$/.test(value || '');
  const upload = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const img = await prepareImageUpload(file, { keepAnimation: true });
      const name = `landing/${Date.now()}-${Math.random().toString(36).slice(2)}.${img.type.split('/')[1]}`;
      const { error } = await supabase.storage.from('product-images').upload(name, img, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: img.type });
      if (error) throw error;
      onChange(supabase.storage.from('product-images').getPublicUrl(name).data.publicUrl);
    } catch (e: any) { toast.error(e.message || 'Upload failed'); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="space-y-2">
      {!compact && (value && !isToken ? <img src={value} alt="" className="h-24 w-full rounded-md border object-cover" /> :
        <div className="flex h-14 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground"><ImageIcon className="mr-1 h-4 w-4" />{isToken ? `Product photo ${Number(value.slice(4, 5)) + 1}` : 'No image'}</div>)}
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}Upload</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => setLib(true)}>Library</Button>
        {[0, 1, 2].map((n) => <Button key={n} type="button" size="sm" variant={value === `{img${n}}` ? 'default' : 'ghost'} className="h-7 px-2 text-xs" title={`Use product photo ${n + 1}`} onClick={() => onChange(`{img${n}}`)}>P{n + 1}</Button>)}
        {value && <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => onChange('')}><X className="h-3 w-3" /></Button>}
      </div>
      <Input value={isToken ? '' : value || ''} onChange={(e) => onChange(e.target.value)} placeholder="or paste an image URL" className="h-8 text-xs" />
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <MediaLibraryModal open={lib} onOpenChange={setLib} onSelect={(urls) => urls[0] && onChange(urls[0])} />
    </div>
  );
}

const MAX_VIDEO_MB = 30;

/** Uploads an MP4 to the site's own storage and hands back its link. */
export function VideoUpload({ onChange }: { onChange: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file?: File | null) => {
    if (!file) return;
    if (file.type !== 'video/mp4') { toast.error('শুধু MP4 ভিডিও দিন'); return; }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) { toast.error(`ভিডিও ${MAX_VIDEO_MB} MB-এর কম হতে হবে`); return; }
    setBusy(true);
    try {
      const name = `landing/video-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`;
      const { error } = await supabase.storage.from('product-images').upload(name, file, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'video/mp4' });
      if (error) throw error;
      onChange(supabase.storage.from('product-images').getPublicUrl(name).data.publicUrl);
      toast.success('ভিডিও আপলোড হয়েছে। Save চাপুন।');
    } catch (e: any) { toast.error(e.message || 'Upload failed'); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" className="h-8 w-full text-xs" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}{busy ? 'আপলোড হচ্ছে…' : 'MP4 আপলোড করুন'}</Button>
      <p className="text-[11px] text-muted-foreground">সর্বোচ্চ {MAX_VIDEO_MB} MB। মোবাইলে দ্রুত চালাতে ১০–১৫ MB রাখুন।</p>
      <input ref={input} type="file" accept="video/mp4" hidden onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  );
}

export function IconField({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const names = LP_ICON_NAMES.filter((n) => n.toLowerCase().includes(q.toLowerCase()));
  const Cur = value ? LP_ICONS[value] : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-9 w-full justify-start gap-2">
          {Cur ? <Cur className="h-4 w-4" /> : value ? <span>{value}</span> : null}<span className="truncate text-xs">{value || 'No icon'}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <div className="relative mb-2"><Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" /><Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search icons" className="h-8 pl-7 text-xs" /></div>
        <div className="grid max-h-56 grid-cols-7 gap-1 overflow-y-auto">
          {names.map((n) => { const I = LP_ICONS[n]; return (
            <button key={n} type="button" title={n} onClick={() => { onChange(n); setOpen(false); }} className={`flex h-9 items-center justify-center rounded border hover:bg-accent ${value === n ? 'border-primary bg-accent' : 'border-transparent'}`}><I className="h-4 w-4" /></button>
          ); })}
        </div>
        <div className="mt-2 flex items-center gap-2"><Input placeholder="or type an emoji" className="h-8 text-xs" maxLength={4} onChange={(e) => e.target.value && onChange(e.target.value)} /><Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => { onChange(''); setOpen(false); }}><Trash2 className="h-3.5 w-3.5" /></Button></div>
      </PopoverContent>
    </Popover>
  );
}

const TOKEN_LIST: { k: string; label: string }[] = [
  { k: 'accent', label: 'Accent' }, { k: 'accentText', label: 'On accent' }, { k: 'text', label: 'Text' }, { k: 'muted', label: 'Muted' },
  { k: 'bg', label: 'Page' }, { k: 'surface', label: 'Card' }, { k: 'deep', label: 'Deep' }, { k: 'white', label: 'White' }, { k: 'black', label: 'Black' },
];
export function ColorField({ value, onChange, theme }: { value?: string; onChange: (v: string | undefined) => void; theme: LandingTheme }) {
  const hex = tokenColor(value, theme) || '#000000';
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {TOKEN_LIST.map((t) => (
          <button key={t.k} type="button" title={t.label} onClick={() => onChange(t.k)} className={`h-6 w-6 rounded-full border ${value === t.k ? 'ring-2 ring-primary ring-offset-1' : ''}`} style={{ background: tokenColor(t.k, theme) }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border p-0.5" />
        <Input value={value && !TOKEN_LIST.some((t) => t.k === value) ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} placeholder={value ? TOKEN_LIST.find((t) => t.k === value)?.label : 'Default'} className="h-8 text-xs" />
        {value && <Button type="button" size="sm" variant="ghost" className="h-8 px-2" onClick={() => onChange(undefined)}><X className="h-3 w-3" /></Button>}
      </div>
    </div>
  );
}

export function NumField({ value, onChange, min = 0, max = 400, step = 1, placeholder }: { value?: number; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number; placeholder?: string }) {
  return <Input type="number" inputMode="decimal" min={min} max={max} step={step} value={value ?? ''} placeholder={placeholder ?? 'auto'} className="h-8 text-xs"
    onChange={(e) => onChange(e.target.value === '' ? undefined : Math.min(max, Math.max(min, Number(e.target.value))))} />;
}

export function Seg<T extends string | number | boolean>({ value, options, onChange }: { value?: T; options: { v: T; label: React.ReactNode; title?: string }[]; onChange: (v: T | undefined) => void }) {
  return (
    <div className="flex overflow-hidden rounded-md border">
      {options.map((o) => (
        <button key={String(o.v)} type="button" title={o.title} onClick={() => onChange(value === o.v ? undefined : o.v)} className={`flex-1 px-2 py-1.5 text-xs ${value === o.v ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>{o.label}</button>
      ))}
    </div>
  );
}
