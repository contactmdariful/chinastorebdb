import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { imageShapeOk, type PopupRules } from '@/lib/popupRules';
import { landingApi } from '@/lib/landingPages';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface AdminPopup {
  id: string; name: string; is_active: boolean; priority: number; starts_at: string | null; ends_at: string | null;
  image_desktop: string | null; image_mobile: string | null; alt_text: string | null; link_url: string | null; rules: Partial<PopupRules>;
  views: number; clicks: number; closes: number;
}
type Form = {
  id?: string; name: string; is_active: boolean; priority: string; starts_at: string; ends_at: string;
  image_desktop: string; image_mobile: string; alt_text: string; link_url: string;
  pages_mode: PopupRules['pages_mode']; paths: string; audience: PopupRules['audience']; exclude_buyers: boolean;
  trigger: PopupRules['trigger']; trigger_value: string; frequency_days: string;
};
const empty: Form = {
  name: '', is_active: true, priority: '0', starts_at: '', ends_at: '', image_desktop: '', image_mobile: '', alt_text: '', link_url: '',
  pages_mode: 'all', paths: '', audience: 'new', exclude_buyers: true, trigger: 'delay', trigger_value: '8', frequency_days: '7',
};
// datetime-local works in local (Dhaka) time; the server stores UTC.
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+06:00` : null);
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '–');

/** Natural size of a picked image, to refuse the wrong shape before uploading. */
const imageSize = (file: File) => new Promise<{ w: number; h: number }>((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { resolve({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
  img.onerror = () => { reject(new Error('Unable to read this image')); URL.revokeObjectURL(url); };
  img.src = url;
});

function ImagePicker({ label, hint, kind, value, onChange }: { label: string; hint: string; kind: 'desktop' | 'mobile'; value: string; onChange: (url: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return void toast.error('Please choose an image file');
    if (file.size > 5 * 1024 * 1024) return void toast.error('Image must be under 5 MB');
    setBusy(true);
    try {
      const { w, h } = await imageSize(file);
      if (!imageShapeOk(w, h, kind)) {
        toast.error(`Wrong size (${w}×${h}). ${kind === 'desktop' ? 'Use 800×800 or 600×800' : 'Use 600×800'} (same shape, bigger is fine).`);
        return;
      }
      const upload = await prepareImageUpload(file, { maxSide: 1200 });
      const name = `popups/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;
      const { error } = await supabase.storage.from('branding').upload(name, upload, { cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });
      if (error) throw error;
      onChange(supabase.storage.from('branding').getPublicUrl(name).data.publicUrl);
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {value ? (
        <div className="relative w-32">
          <img src={value} alt={label} className="w-32 rounded-lg border object-cover" />
          <Button type="button" variant="destructive" size="icon" className="absolute -right-2 -top-2 h-6 w-6" aria-label={`Remove ${label}`} onClick={() => onChange('')}><X className="h-3 w-3" /></Button>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs text-muted-foreground hover:border-primary">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}{busy ? 'Uploading…' : 'Upload'}
        </button>
      )}
      <p className="text-xs text-muted-foreground">{hint}</p>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={pick} />
    </div>
  );
}

/** Offer popups: an image that opens for the right visitor at the right moment. The browser applies the rules; the numbers come from the server. */
export default function Popups() {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['admin-popups'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_popups' as never, { _days: 30 } as never);
      if (error) throw error;
      return data as { days: number; popups: AdminPopup[] };
    },
  });
  const popups = data?.popups ?? [];
  // Pages to link to, only loaded while the form is open.
  const { data: targets } = useQuery({
    queryKey: ['admin-popup-link-targets'],
    enabled: !!form,
    queryFn: async () => {
      const [p, c, l] = await Promise.all([
        supabase.from('products').select('slug, name_en').eq('is_active', true).order('name_en').limit(500),
        supabase.from('categories').select('slug, name_en').eq('is_active', true).order('name_en').limit(300),
        landingApi.list().then((r) => r.pages.filter((x) => x.live ?? x.status === 'published')).catch(() => []),
      ]);
      return {
        products: (p.data ?? []) as { slug: string; name_en: string }[],
        categories: (c.data ?? []) as { slug: string; name_en: string }[],
        landing: l.map((x) => ({ slug: x.slug, title: x.title })),
      };
    },
  });
  const save = useMutation({
    mutationFn: async (f: Form) => {
      const rules = {
        pages_mode: f.pages_mode, paths: f.paths.split('\n').map((x) => x.trim()).filter(Boolean), audience: f.audience, exclude_buyers: f.exclude_buyers,
        trigger: f.trigger, trigger_value: Number(f.trigger_value) || 0, frequency_days: Number(f.frequency_days),
      };
      const { error } = await supabase.rpc('admin_popup_save' as never, {
        _id: f.id ?? null, _name: f.name, _is_active: f.is_active, _priority: Number(f.priority) || 0, _starts_at: fromLocal(f.starts_at), _ends_at: fromLocal(f.ends_at),
        _image_desktop: f.image_desktop || null, _image_mobile: f.image_mobile || null, _alt_text: f.alt_text || null, _link_url: f.link_url || null, _rules: rules,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Popup saved'); setForm(null); qc.invalidateQueries({ queryKey: ['admin-popups'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const fromPopup = (p: AdminPopup): Form => ({
    id: p.id, name: p.name, is_active: p.is_active, priority: String(p.priority), starts_at: toLocal(p.starts_at), ends_at: toLocal(p.ends_at),
    image_desktop: p.image_desktop ?? '', image_mobile: p.image_mobile ?? '', alt_text: p.alt_text ?? '', link_url: p.link_url ?? '',
    pages_mode: p.rules.pages_mode ?? 'all', paths: (p.rules.paths ?? []).join('\n'), audience: p.rules.audience ?? 'all', exclude_buyers: !!p.rules.exclude_buyers,
    trigger: p.rules.trigger ?? 'delay', trigger_value: String(p.rules.trigger_value ?? 8), frequency_days: String(p.rules.frequency_days ?? 7),
  });
  const toggle = (p: AdminPopup) => save.mutate({ ...fromPopup(p), is_active: !p.is_active });
  const valid = !!form && form.name.trim().length >= 2 && (!!form.image_desktop || !!form.image_mobile) && (form.pages_mode !== 'specific' || form.paths.trim() !== '');
  const addPath = (path: string) => form && setForm({ ...form, pages_mode: 'specific', paths: [...form.paths.split('\n').map((x) => x.trim()).filter(Boolean), path].filter((x, i, a) => a.indexOf(x) === i).join('\n') });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Popups</h1>
            <p className="text-muted-foreground">An offer image that opens for the right visitor at the right moment. A visitor sees at most one popup per visit, never on checkout, cart, order or account pages, and after closing it stays away for the days you choose.</p>
          </div>
          <Button onClick={() => setForm({ ...empty })}><Plus className="mr-2 h-4 w-4" />New popup</Button>
        </div>

        {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : popups.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">No popups yet. Nothing pops up on the site until you add one.</CardContent></Card>
        ) : (
          <div className="grid gap-3">
            {popups.map((p) => (
              <Card key={p.id}>
                <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  {(p.image_mobile || p.image_desktop) && <img src={p.image_mobile || p.image_desktop || ''} alt="" className="h-20 w-16 rounded-md border object-cover" />}
                  <div className="min-w-[10rem]">
                    <p className="font-semibold">{p.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge variant={p.is_active ? 'default' : 'secondary'}>{p.is_active ? 'On' : 'Off'}</Badge>
                      <Badge variant="outline">{p.rules.audience === 'new' ? 'New visitors' : p.rules.audience === 'returning' ? 'Returning visitors' : 'Everyone'}</Badge>
                    </div>
                  </div>
                  <div className="min-w-[12rem] flex-1 text-sm">
                    <p className="font-medium">{p.rules.trigger === 'scroll' ? `After ${p.rules.trigger_value}% scroll` : p.rules.trigger === 'exit' ? 'When leaving the page' : `After ${p.rules.trigger_value} seconds`} · {p.rules.pages_mode === 'home' ? 'home page' : p.rules.pages_mode === 'specific' ? `${p.rules.paths?.length ?? 0} chosen page(s)` : 'all pages'}</p>
                    <p className="text-muted-foreground">{p.ends_at ? `Until ${new Date(p.ends_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'No end date'}{p.link_url ? ` · opens ${p.link_url}` : ' · no link'}</p>
                  </div>
                  <div className="text-sm">
                    <p><span className="font-semibold">{p.views}</span> shown · <span className="font-semibold">{p.clicks}</span> clicks ({pct(p.clicks, p.views)}) · {p.closes} closed</p>
                    <p className="text-muted-foreground">last 30 days</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <Switch aria-label={`${p.name} on`} checked={p.is_active} onCheckedChange={() => toggle(p)} disabled={save.isPending} />
                    <Button variant="outline" size="sm" onClick={() => setForm(fromPopup(p))} aria-label={`Edit ${p.name}`}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Popups are switched off, not deleted, so the numbers stay. "New visitor" means a browser that had not opened the site before; "left out past buyers" works for orders placed from the same browser. Meta and Google events are not sent for popups.</p>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[calc(100dvh-24px)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit popup' : 'New popup'}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1.5"><Label htmlFor="pp-name">Name (only you see it)</Label>
                  <Input id="pp-name" value={form.name} maxLength={120} placeholder="Eid first-visit offer" onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="pp-start">Starts (optional)</Label><Input id="pp-start" type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="pp-end">Ends (optional)</Label><Input id="pp-end" type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="pp-prio">Priority (higher goes first)</Label><Input id="pp-prio" type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></div>
                <div className="flex items-end gap-2 pb-2"><Switch id="pp-on" checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label htmlFor="pp-on">On</Label></div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-lg border p-3">
                <ImagePicker label="Desktop image" kind="desktop" value={form.image_desktop} onChange={(v) => setForm({ ...form, image_desktop: v })} hint="800×800 or 600×800 px. Max 5 MB." />
                <ImagePicker label="Mobile image" kind="mobile" value={form.image_mobile} onChange={(v) => setForm({ ...form, image_mobile: v })} hint="600×800 px. If empty, the desktop image is used." />
                <div className="col-span-2 space-y-1.5"><Label htmlFor="pp-alt">Image description (for screen readers)</Label>
                  <Input id="pp-alt" value={form.alt_text} maxLength={160} onChange={(e) => setForm({ ...form, alt_text: e.target.value })} /></div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pp-link">Where the image takes the visitor (optional)</Label>
                <Input id="pp-link" value={form.link_url} placeholder="/shop or /product/my-item or https://…" onChange={(e) => setForm({ ...form, link_url: e.target.value })} />
                <div className="grid grid-cols-3 gap-2">
                  {([['Product', targets?.products.map((p) => ({ v: `/product/${p.slug}`, l: p.name_en }))], ['Category', targets?.categories.map((c) => ({ v: `/category/${c.slug}`, l: c.name_en }))], ['Landing page', targets?.landing.map((p) => ({ v: `/lp/${p.slug}`, l: p.title }))]] as const).map(([label, list]) => (
                    <Select key={label} value="" onValueChange={(v) => setForm({ ...form, link_url: v })}>
                      <SelectTrigger aria-label={`Link to a ${label}`}><SelectValue placeholder={label} /></SelectTrigger>
                      <SelectContent>{(list ?? []).map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
                    </Select>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <Label>Where it shows</Label>
                <Select value={form.pages_mode} onValueChange={(v) => setForm({ ...form, pages_mode: v as Form['pages_mode'] })}>
                  <SelectTrigger aria-label="Pages"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All pages (not landing pages)</SelectItem>
                    <SelectItem value="home">Home page only</SelectItem>
                    <SelectItem value="specific">Chosen pages</SelectItem>
                  </SelectContent>
                </Select>
                {form.pages_mode === 'specific' && (
                  <>
                    <Textarea aria-label="Chosen pages" rows={4} value={form.paths} placeholder={'/\n/product/my-item\n/category/*\n/lp/eid-offer'} onChange={(e) => setForm({ ...form, paths: e.target.value })} />
                    <div className="flex flex-wrap gap-1.5">
                      {[['Home', '/'], ['All products', '/product/*'], ['All categories', '/category/*'], ['Shop', '/shop']].map(([l, v]) => <Button key={v} type="button" size="sm" variant="outline" onClick={() => addPath(v)}>{l}</Button>)}
                    </div>
                    <p className="text-xs text-muted-foreground">One page per line. A * at the end means everything under it. Landing pages are included only when you list them here.</p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                <div className="space-y-1.5"><Label>Who sees it</Label>
                  <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v as Form['audience'] })}>
                    <SelectTrigger aria-label="Audience"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="new">New visitors</SelectItem><SelectItem value="returning">Returning visitors</SelectItem><SelectItem value="all">Everyone</SelectItem></SelectContent>
                  </Select></div>
                <div className="flex items-end gap-2 pb-2"><Switch id="pp-buyers" checked={form.exclude_buyers} onCheckedChange={(v) => setForm({ ...form, exclude_buyers: v })} /><Label htmlFor="pp-buyers" className="leading-snug">Leave out people who ordered before</Label></div>
                <div className="space-y-1.5"><Label>When it opens</Label>
                  <Select value={form.trigger} onValueChange={(v) => setForm({ ...form, trigger: v as Form['trigger'], trigger_value: v === 'scroll' ? '50' : v === 'delay' ? '8' : '0' })}>
                    <SelectTrigger aria-label="Trigger"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="delay">After some seconds</SelectItem><SelectItem value="scroll">After scrolling</SelectItem><SelectItem value="exit">When about to leave (desktop)</SelectItem></SelectContent>
                  </Select></div>
                {form.trigger !== 'exit' ? (
                  <div className="space-y-1.5"><Label htmlFor="pp-tv">{form.trigger === 'scroll' ? 'Scrolled % of the page' : 'Seconds after the page opens (3 or more)'}</Label>
                    <Input id="pp-tv" type="number" min={form.trigger === 'scroll' ? 10 : 3} max={form.trigger === 'scroll' ? 95 : 120} value={form.trigger_value} onChange={(e) => setForm({ ...form, trigger_value: e.target.value })} /></div>
                ) : <p className="self-end pb-2 text-xs text-muted-foreground">On a phone there is no mouse to leave with, so it opens after 20 seconds instead.</p>}
                <div className="space-y-1.5"><Label>After the visitor closes it</Label>
                  <Select value={form.frequency_days} onValueChange={(v) => setForm({ ...form, frequency_days: v })}>
                    <SelectTrigger aria-label="Frequency"><SelectValue /></SelectTrigger>
                    <SelectContent>{[['0', 'Show again on the next visit'], ['1', 'Wait 1 day'], ['3', 'Wait 3 days'], ['7', 'Wait 7 days'], ['14', 'Wait 14 days'], ['30', 'Wait 30 days']].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                  </Select></div>
              </div>

              {(form.image_desktop || form.image_mobile) && (
                <div className="space-y-1.5">
                  <Label>Preview</Label>
                  <div className="flex flex-wrap items-start gap-4 rounded-lg bg-black/60 p-4">
                    {[['Desktop', form.image_desktop || form.image_mobile, 'w-56'], ['Mobile', form.image_mobile || form.image_desktop, 'w-28']].map(([l, src, w]) => (
                      <figure key={l} className="space-y-1 text-center text-xs text-white">
                        <div className={`relative ${w}`}>
                          <img src={src} alt={`${l} preview`} className="w-full rounded-lg object-contain" />
                          <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white text-black shadow"><X className="h-3.5 w-3.5" /></span>
                        </div>
                        <figcaption>{l}</figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button disabled={save.isPending || !valid} onClick={() => form && save.mutate(form)}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save popup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
