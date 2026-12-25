import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Home, Loader2, Pencil, Plus, RotateCcw, Search, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { landingApi, type LandingPage } from '@/lib/landingPages';
import { aiApi, useAiStatus } from '@/lib/landingAi';
import { pageFromCopy } from '@/lib/lp/aiBuild';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { BLANK_TEMPLATE, TEMPLATES, contentFromTemplate } from '@/lib/lp/presets';
import Render from '@/components/landing/v2/Render';
import { ScaledPreview, MOCK_PRODUCT } from '@/components/landing/editor/TemplatePreview';
import { useProduct } from '@/hooks/useProducts';
import { getPublicOrigin } from '@/lib/utils';

export const useAdminProducts = () => useQuery({
  queryKey: ['admin-lp-products'],
  queryFn: async () => {
    const { data, error } = await supabase.from('products').select('id,name_en,slug').order('name_en').limit(500);
    if (error) throw error;
    return (data || []) as { id: string; name_en: string; slug: string }[];
  },
});

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export function NewPageDialog({ open, onClose, initialTpl = 'classic' }: { open: boolean; onClose: () => void; initialTpl?: string }) {
  const nav = useNavigate();
  const { data: products = [] } = useAdminProducts();
  const [tpl, setTpl] = useState(initialTpl);
  useEffect(() => { if (open) setTpl(initialTpl); }, [open, initialTpl]);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [productId, setProductId] = useState('');
  const { data: ai } = useAiStatus();
  const [useAi, setUseAi] = useState(false);
  const [brief, setBrief] = useState('');
  const [tone, setTone] = useState('বন্ধুত্বপূর্ণ ও বিশ্বাসযোগ্য');
  const create = useMutation({
    mutationFn: async () => {
      const prod = products.find((p) => p.id === productId);
      if (useAi && ai?.enabled && productId) {
        const args = { product_id: productId, brief, tone };
        const [a, b] = await Promise.all([aiApi.copyA(args), aiApi.copyB(args)]);
        const res = await landingApi.save({
          title: title.trim(), slug: slug || slugify(title) || slugify(prod?.slug || '') || `page-${Date.now().toString(36)}`,
          product_id: productId, template_key: tpl, mode: 'builder', status: 'draft', content: pageFromCopy(a, b, tpl) as any,
          seo_title: b.seo_title || null, seo_description: b.seo_description || null,
        });
        return res.page;
      }
      const res = await landingApi.save({
        title: title.trim(), slug: slug || slugify(title) || slugify(prod?.slug || '') || `page-${Date.now().toString(36)}`,
        product_id: productId || null, template_key: tpl, mode: 'builder', status: 'draft', content: contentFromTemplate(tpl) as any,
      });
      return res.page;
    },
    onSuccess: (p) => { toast.success('Page created'); nav(`/admin/landing-pages/${p.slug || p.id}`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const prod = products.find((p) => p.id === productId);
  const { data: realProduct } = useProduct(prod?.slug || '');
  const preview = realProduct || MOCK_PRODUCT;
  const [full, setFull] = useState<string | null>(null);
  const [fullMobile, setFullMobile] = useState(false);
  const all = [...TEMPLATES, BLANK_TEMPLATE];
  return (
    <>
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader><DialogTitle>New landing page</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div><Label>Page name</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Honey offer page" /></div>
          <div><Label>URL</Label><Input value={slug} onChange={(e) => setSlug(slugify(e.target.value))} placeholder={slugify(title) || 'honey-offer'} /><p className="mt-1 text-xs text-muted-foreground">/lp/{slug || slugify(title) || '…'}</p></div>
          <div><Label>Product</Label>
            <Select value={productId} onValueChange={setProductId}><SelectTrigger><SelectValue placeholder="Choose a product" /></SelectTrigger>
              <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en}</SelectItem>)}</SelectContent></Select></div>
        </div>
        {ai?.enabled && (
          <div className={`space-y-2 rounded-xl border p-3 ${useAi ? 'border-primary bg-primary/5' : ''}`}>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} /><Sparkles className="h-4 w-4" />Write the page with AI</label>
            {useAi && (<>
              <p className="text-xs text-muted-foreground">The AI writes the Bengali copy from the product's details and your notes. The template below decides the look. Choose a product above. Add real customer reviews yourself afterwards.</p>
              <Textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={3} placeholder="Offer, who it is for, what makes it special. e.g. সুন্দরবনের খাঁটি মধু, ১ কেজি ৮৫০ টাকা, ঢাকায় ২৪ ঘণ্টায় ডেলিভারি" />
              <Select value={tone} onValueChange={setTone}><SelectTrigger className="h-8 w-64 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{['বন্ধুত্বপূর্ণ ও বিশ্বাসযোগ্য', 'প্রিমিয়াম ও মার্জিত', 'অফার ও তাড়াহুড়ো (urgency)', 'তথ্যভিত্তিক ও সংক্ষিপ্ত'].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select>
              {!productId && <p className="text-xs text-amber-600">Choose a product first.</p>}
            </>)}
          </div>
        )}
        <div>
          <Label>Choose a template <span className="font-normal text-muted-foreground">(everything in it can be edited afterwards)</span></Label>
          <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {all.map((t) => (
              <div key={t.key} className={`overflow-hidden rounded-xl border bg-card transition ${tpl === t.key ? 'border-primary ring-2 ring-primary' : 'hover:border-primary/50'}`}>
                <button type="button" onClick={() => setTpl(t.key)} className="block w-full text-left">
                  <ScaledPreview content={contentFromTemplate(t.key)} product={preview} height={230} className="border-b" />
                  <div className="p-3"><p className="font-semibold">{t.name}</p><p className="line-clamp-2 text-xs text-muted-foreground">{t.description}</p></div>
                </button>
                <div className="flex gap-2 px-3 pb-3"><Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={() => setFull(t.key)}>Preview</Button></div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!title.trim() || create.isPending || (useAi && !productId)} onClick={() => create.mutate()}>{create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{create.isPending && useAi ? 'Writing the page…' : useAi ? 'Create with AI' : 'Create page'}</Button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!full} onOpenChange={(o) => !o && setFull(null)}>
      <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col">
        <DialogHeader><DialogTitle className="flex items-center gap-3">Template preview
          <span className="flex gap-1"><Button size="sm" variant={fullMobile ? 'outline' : 'default'} onClick={() => setFullMobile(false)}>Desktop</Button><Button size="sm" variant={fullMobile ? 'default' : 'outline'} onClick={() => setFullMobile(true)}>Mobile</Button></span>
          <Button size="sm" className="ml-auto" onClick={() => { if (full) setTpl(full); setFull(null); }}>Use this template</Button></DialogTitle></DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-muted/40 p-2">
          {full && <div style={{ width: fullMobile ? 390 : '100%', margin: '0 auto' }}><Render content={contentFromTemplate(full)} product={preview} /></div>}
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

type Tab = 'all' | 'live' | 'draft' | 'scheduled' | 'trash';
const TABS: { key: Tab; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'live', label: 'Live' }, { key: 'draft', label: 'Draft' }, { key: 'scheduled', label: 'Scheduled' }, { key: 'trash', label: 'Trash' }];
const dhaka = (iso?: string | null) => (iso ? new Date(iso.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? '' : 'Z')).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' }) : '');

export const pageState = (p: LandingPage): Exclude<Tab, 'all' | 'trash'> => (p.status === 'scheduled' && !p.live ? 'scheduled' : p.live || p.status === 'published' ? 'live' : 'draft');

export default function LandingPages() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('landing.manage');
  const [params, setParams] = useSearchParams();
  const creating = params.get('new') === '1';
  const startTpl = [...TEMPLATES, BLANK_TEMPLATE].some((t) => t.key === params.get('tpl')) ? params.get('tpl')! : 'classic';
  const setCreating = (on: boolean) => setParams(on ? { new: '1' } : {}, { replace: true });
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['admin-landing-pages', tab === 'trash'], queryFn: () => landingApi.list(tab === 'trash') });
  const { data: products = [] } = useAdminProducts();
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-landing-pages'] });
  const onErr = (e: Error) => toast.error(e.message);
  const homeId = data?.home_id ?? null;
  const setHome = useMutation({ mutationFn: landingApi.setHome, onSuccess: (r) => { toast.success(r.home_id ? 'This page now shows on the main domain' : 'Removed from the main domain'); refresh(); qc.invalidateQueries({ queryKey: ['landing-home'] }); }, onError: onErr });
  const dup = useMutation({ mutationFn: landingApi.duplicate, onSuccess: () => { toast.success('Duplicated'); refresh(); }, onError: onErr });
  const del = useMutation({ mutationFn: landingApi.remove, onSuccess: () => { toast.success('Moved to trash'); refresh(); }, onError: onErr });
  const restore = useMutation({ mutationFn: landingApi.restore, onSuccess: () => { toast.success('Restored'); refresh(); }, onError: onErr });
  const purge = useMutation({ mutationFn: landingApi.purge, onSuccess: () => { toast.success('Deleted for good'); refresh(); }, onError: onErr });
  const url = (slug: string) => `${getPublicOrigin()}/lp/${slug}`;
  const pages = (data?.pages ?? []).filter((p) => (tab === 'all' || tab === 'trash' || pageState(p) === tab) && (!q.trim() || `${p.title} ${p.slug}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <AdminLayout>
      <AdminPageHeader title="Landing pages" description="A separate order page for a product. One of them can show on the main domain; use each page’s link in your ads.">
        {canManage && <Button onClick={() => setCreating(true)}><Plus className="mr-2 h-4 w-4" />New page</Button>}
      </AdminPageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1">{TABS.map((t) => <Button key={t.key} size="sm" variant={tab === t.key ? 'default' : 'outline'} onClick={() => setTab(t.key)}>{t.label}</Button>)}</div>
        <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages" className="h-9 pl-8" /></div>
      </div>
      {isLoading ? <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin" /> : pages.length === 0 ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">{tab === 'trash' ? 'The trash is empty.' : q || tab !== 'all' ? 'No pages match.' : 'No pages yet. Press “New page” and pick a template.'}</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {pages.map((p) => { const st = pageState(p); return (
            <Card key={p.id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.title}</p>
                <p className="truncate text-xs text-muted-foreground">/lp/{p.slug} · {products.find((x) => x.id === p.product_id)?.name_en || 'No product'} · {p.views} visits{p.status === 'scheduled' && p.publish_at ? ` · goes live ${dhaka(p.publish_at)}` : ''}</p>
              </div>
              {tab !== 'trash' && <Badge variant={st === 'live' ? 'default' : 'secondary'}>{st === 'live' ? 'Live' : st === 'scheduled' ? 'Scheduled' : 'Draft'}</Badge>}
              {tab !== 'trash' && homeId === p.id && <Badge variant="outline" className="border-primary text-primary"><Home className="mr-1 h-3 w-3" />{p.live ? 'Main domain' : 'Main domain (not live)'}</Badge>}
              {tab !== 'trash' && canManage && (homeId === p.id
                ? <Button size="sm" variant="ghost" disabled={setHome.isPending} onClick={() => { if (confirm('Remove this page from the main domain? Visitors will see a “coming soon” page there.')) setHome.mutate(''); }}>Remove from main domain</Button>
                : p.live && <Button size="sm" variant="outline" disabled={setHome.isPending} onClick={() => setHome.mutate(p.id)}><Home className="mr-1 h-4 w-4" />Show on main domain</Button>)}
              {tab === 'trash' ? (
                canManage && <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => restore.mutate(p.id)}><RotateCcw className="mr-1 h-4 w-4" />Restore</Button>
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => { if (confirm(`Delete “${p.title}” for good? This cannot be undone.`)) purge.mutate(p.id); }}><Trash2 className="mr-1 h-4 w-4" />Delete forever</Button>
                </div>
              ) : (
                <div className="flex gap-1">
                  <Button size="icon" variant="outline" title="Copy link" onClick={() => { navigator.clipboard?.writeText(url(p.slug)); toast.success('Link copied'); }}><Copy className="h-4 w-4" /></Button>
                  <Button size="icon" variant="outline" title="Open" asChild><a href={`/lp/${p.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button>
                  {canManage && <>
                    <Button size="icon" variant="outline" title="Edit" onClick={() => nav(`/admin/landing-pages/${p.slug || p.id}`)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="outline" title="Duplicate" onClick={() => dup.mutate(p.id)}><Copy className="h-4 w-4 opacity-50" /></Button>
                    <Button size="icon" variant="outline" title="Move to trash" onClick={() => { if (confirm(`Move “${p.title}” to the trash? Visitors will no longer see it. You can restore it later.`)) del.mutate(p.id); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </>}
                </div>
              )}
            </CardContent></Card>); })}
        </div>
      )}
      <NewPageDialog open={creating && canManage} initialTpl={startTpl} onClose={() => setCreating(false)} />
    </AdminLayout>
  );
}
