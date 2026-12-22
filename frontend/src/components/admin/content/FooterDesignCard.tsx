import { useEffect, useRef, useState } from 'react';
import { CreditCard, Loader2, RotateCcw, Save, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { DEFAULT_FOOTER_DESIGN, DEFAULT_PAYMENT_IMAGE, parseFooterDesign, type FooterDesign } from '@/lib/footerDesign';
import { useFooterSettings, useUpdateFooterSettings } from '@/hooks/useFooterSettings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

const COLORS: [keyof FooterDesign, string][] = [
  ['bg', 'Background (top)'], ['bgTo', 'Background (bottom)'], ['accent', 'Accent (underlines, icons, glow)'],
  ['text', 'Text'], ['card', 'Contact card'], ['payBg', 'Payment bar background'], ['payText', 'Payment bar text'],
];
const TOGGLES: [keyof FooterDesign, string][] = [
  ['showSocial', 'Social icons'], ['showContact', 'Contact cards'], ['showPayment', 'Payment bar (We Accept)'],
  ['showWave', 'Glowing wave at the bottom'], ['animate', 'Animations'], ['payIcon', 'Card icon in payment bar'],
];

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5" />
      <Input value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} className="h-9 w-28 font-mono text-xs" maxLength={7} />
    </div>
  );
}

/** Footer look: colours, what to show, the "We Accept" image and its size, texts. */
export default function FooterDesignCard() {
  const { data: settings, isLoading } = useFooterSettings();
  const update = useUpdateFooterSettings();
  const [d, setD] = useState<FooterDesign>(DEFAULT_FOOTER_DESIGN);
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings) { setD(parseFooterDesign(settings.design)); setImg(settings.payment_image_url || ''); }
  }, [settings]);

  const set = <K extends keyof FooterDesign>(k: K, v: FooterDesign[K]) => setD((p) => ({ ...p, [k]: v }));

  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast.error('Please choose an image file'); return; }
    if (f.size > 3 * 1024 * 1024) { toast.error('Maximum file size is 3MB'); return; }
    setBusy(true);
    try {
      const prepared = await prepareImageUpload(f);
      const path = `footer/payments-${Date.now()}.webp`;
      const { error } = await supabase.storage.from('branding').upload(path, prepared, { upsert: true, cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, contentType: 'image/webp' });
      if (error) throw error;
      setImg(supabase.storage.from('branding').getPublicUrl(path).data.publicUrl);
      toast.success('Image uploaded. Press Save to publish it.');
    } catch (e: any) { toast.error(e?.message || 'Upload failed'); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };

  const save = async () => {
    try { await update.mutateAsync({ design: JSON.stringify(d), payment_image_url: img || null }); toast.success('Footer design saved'); }
    catch { toast.error('Failed to save'); }
  };

  if (isLoading) return null;
  const shown = img || DEFAULT_PAYMENT_IMAGE;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Footer Design</CardTitle>
        <CardDescription>Colours, what to show, the payment image and its size. The footer updates after you save.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-8">
        <div className="space-y-4">
          <h3 className="font-medium">Payment bar (We Accept)</h3>
          <div className="rounded-2xl p-4" style={{ background: d.bg }}>
            <div className="flex flex-col gap-3 rounded-2xl px-4 py-3 sm:flex-row sm:items-center sm:gap-5" style={{ background: d.payBg, color: d.payText }}>
              <div className="flex items-center gap-3">
                {d.payIcon && <CreditCard className="h-8 w-8" style={{ color: d.accent }} />}
                <div className="leading-tight"><p className="font-extrabold">{d.payTitle}</p><p className="text-sm opacity-60">{d.paySub}</p></div>
              </div>
              <div className="min-w-0 flex-1 overflow-x-auto"><img src={shown} alt="" style={{ height: d.payImgH }} className="mx-auto block w-auto max-w-none object-contain" /></div>
            </div>
            <p className="mt-2 text-center text-[11px] text-white/50">Preview at desktop height</p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label>Payment image (one picture with all the logos)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
                <Button type="button" variant="outline" disabled={busy} onClick={() => file.current?.click()}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}Upload new image
                </Button>
                {img && <Button type="button" variant="ghost" onClick={() => setImg('')}><RotateCcw className="mr-2 h-4 w-4" />Use default image</Button>}
              </div>
              <Input value={img} onChange={(e) => setImg(e.target.value)} placeholder="Or paste an image link (empty = default)" />
              <p className="text-xs text-muted-foreground">A wide picture on a light background works best (for example 1300×115).</p>
            </div>
            <div className="space-y-2"><Label>Image height on desktop: {d.payImgH}px</Label>
              <input type="range" min={24} max={120} value={d.payImgH} onChange={(e) => set('payImgH', +e.target.value)} className="w-full" /></div>
            <div className="space-y-2"><Label>Image height on mobile: {d.payImgHM}px</Label>
              <input type="range" min={16} max={80} value={d.payImgHM} onChange={(e) => set('payImgHM', +e.target.value)} className="w-full" />
              <p className="text-xs text-muted-foreground">If it is wider than the phone screen, it scrolls sideways.</p></div>
            <div className="space-y-2"><Label>Title</Label><Input value={d.payTitle} onChange={(e) => set('payTitle', e.target.value)} /></div>
            <div className="space-y-2"><Label>Sub-title</Label><Input value={d.paySub} onChange={(e) => set('paySub', e.target.value)} /></div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-medium">Colours</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {COLORS.map(([k, label]) => (
              <div key={k} className="space-y-1.5"><Label className="text-xs">{label}</Label><ColorInput value={d[k] as string} onChange={(v) => set(k, v as never)} /></div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-medium">Show / hide</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TOGGLES.map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{label}</span><Switch checked={d[k] as boolean} onCheckedChange={(v) => set(k, v as never)} />
              </label>
            ))}
          </div>
          <div className="space-y-2 sm:max-w-sm">
            <Label>Cookie / ad preferences link text</Label>
            <Input value={d.cookieLabel} onChange={(e) => set('cookieLabel', e.target.value)} placeholder="Leave empty to hide the link" />
            <p className="text-xs text-muted-foreground">Shown next to the copyright line. It opens the advertising preferences page.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={update.isPending}><Save className="mr-2 h-4 w-4" />Save design</Button>
          <Button type="button" variant="outline" onClick={() => { setD(DEFAULT_FOOTER_DESIGN); setImg(''); }}><RotateCcw className="mr-2 h-4 w-4" />Reset to default design</Button>
        </div>
      </CardContent>
    </Card>
  );
}
