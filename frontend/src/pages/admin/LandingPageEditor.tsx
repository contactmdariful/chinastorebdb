import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showAddress } from '@/lib/adminPaths';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Eye, EyeOff, History as HistoryIcon, Layers, Loader2, Monitor, PanelLeft, Plus, Redo2, Save, Smartphone, Tablet, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { landingApi, type LandingPage } from '@/lib/landingPages';
import { useProduct } from '@/hooks/useProducts';
import { usePackageProducts } from '@/hooks/usePackageProducts';
import { useQuery as usePriceQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { LP_ICONS } from '@/lib/lp/icons';
import { isV2, WIDGET_LABELS, type LandingTheme, type PageContent, type Section, type Style, type Widget, type WidgetType } from '@/lib/lp/model';
import { contentFromTemplate, newSection, newWidget, TEMPLATES } from '@/lib/lp/presets';
import { addSection, duplicateNode, hist, insertWidget, kindOf, moveNode, moveWidget, patchNode, patchStyleFor, resetDevice, effectiveStyle, removeNode, sectionOf, setColumnSpans, setProps, type History } from '@/lib/lp/ops';
import { findColumn, findSection, findWidget } from '@/lib/lp/model';
import Render from '@/components/landing/v2/Render';
import InlineOrder from '@/components/landing/v2/InlineOrder';
import { MOCK_PRODUCT } from '@/components/landing/editor/TemplatePreview';
import Inspector from '@/components/landing/editor/Inspector';
import { ColorField, Row, NumField, ImageField } from '@/components/landing/editor/fields';
import { Gradient } from '@/components/landing/editor/Inspector';
import { AiAssistant, AiRewrite, BlocksPanel, HistoryDialog, PublishDialog } from '@/components/landing/editor/EditorExtras';
import { auditPage } from '@/lib/lp/audit';
import { useAiStatus } from '@/lib/landingAi';
import { useAuth } from '@/contexts/AuthContext';
import { freshSection } from '@/lib/lp/ops';
import { useAdminProducts } from './LandingPages';
import { getPublicOrigin } from '@/lib/utils';
import { FONT_OPTIONS, FONT_STACKS } from '@/lib/lp/fonts';

const PALETTE: { group: string; types: WidgetType[] }[] = [
  { group: 'Basic', types: ['heading', 'text', 'image', 'button', 'badge', 'spacer', 'divider'] },
  { group: 'Product', types: ['price', 'checkout', 'countdown', 'gallery', 'compare'] },
  { group: 'Content', types: ['icon-box', 'icon-list', 'review', 'faq', 'video', 'html'] },
  { group: 'Slider, proof & more', types: ['slider', 'reviews', 'marquee', 'stockbar', 'table', 'matrix', 'pricetiles', 'cards'] },
  { group: 'Conversion & motion', types: ['counter', 'steps', 'tabs', 'popup', 'vreviews'] },
];
const WICON: Record<WidgetType, string> = { heading: 'Award', text: 'Feather', image: 'Camera', video: 'Tv', button: 'Hand', 'icon-box': 'Gem', 'icon-list': 'CheckCircle2', gallery: 'Boxes', review: 'Star', faq: 'MessageCircle', price: 'Tag', countdown: 'Timer', badge: 'BadgeCheck', spacer: 'Ruler', divider: 'Scissors', compare: 'Eye', checkout: 'ShoppingCart', html: 'Cog', slider: 'Boxes', reviews: 'Star', marquee: 'Wind', stockbar: 'Battery', table: 'Scale', pricetiles: 'Tag', cards: 'Boxes', matrix: 'Scale', counter: 'Trophy', steps: 'Rocket', tabs: 'Box', popup: 'Gift', vreviews: 'Tv' };
const SECTION_LAYOUTS: number[][] = [[12], [6, 6], [4, 4, 4], [8, 4], [4, 8], [3, 3, 3, 3]];
const DEVICES = { desktop: { w: 1200, icon: Monitor, label: 'Desktop' }, tablet: { w: 768, icon: Tablet, label: 'Tablet' }, mobile: { w: 390, icon: Smartphone, label: 'Mobile' } } as const;

const emptyHtmlContent = (): PageContent => ({ ...contentFromTemplate('blank'), sections: [] });

export default function LandingPageEditor() {
  const { id = '' } = useParams<{ id: string }>();
  const nav = useNavigate();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-landing-page', id], queryFn: () => landingApi.load(id), staleTime: Infinity, refetchOnWindowFocus: false });
  const { data: products = [] } = useAdminProducts();
  // The address shows the saved slug (/admin/landing-pages/shoe-rack); an old id link turns into it.
  const savedSlug = data?.page?.slug;
  useEffect(() => { if (savedSlug) showAddress(`/admin/landing-pages/${encodeURIComponent(savedSlug)}`); }, [savedSlug]);

  const [meta, setMeta] = useState<Omit<LandingPage, 'content'> | null>(null);
  const [h, setH] = useState<History | null>(null);
  const [html, setHtml] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [device, setDevice] = useState<keyof typeof DEVICES>('desktop');
  const [leftOpen, setLeftOpen] = useState(false);
  const [css, setCss] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { data: ai } = useAiStatus();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('landing.manage');
  const [dirty, setDirty] = useState(false);
  const loaded = useRef(false);
  const [canvasW, setCanvasW] = useState(1200);
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = mainRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setCanvasW(el.clientWidth)); ro.observe(el); setCanvasW(el.clientWidth);
    return () => ro.disconnect();
  }, [h === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!data?.page || loaded.current) return;
    loaded.current = true;
    const { content, custom_html, ...rest } = data.page;
    setMeta(rest as any); setHtml(custom_html || ''); setCss((rest as any).custom_css || '');
    setH(hist.init(isV2(content) ? content : contentFromTemplate(rest.template_key && rest.template_key !== 'blank' ? rest.template_key : 'classic')));
    if (!isV2(content)) setDirty(true);
  }, [data]);

  const content = h?.present;
  const prodSlug = products.find((p) => p.id === meta?.product_id)?.slug || '';
  const { data: realProduct } = useProduct(prodSlug);
  const packageIds = content?.productIds?.length && meta?.product_id ? [meta.product_id, ...content.productIds.filter((x) => x !== meta.product_id)] : [];
  const { data: packageRows = [] } = usePriceQuery({
    queryKey: ['admin-lp-packages', packageIds.join()], enabled: packageIds.length > 1,
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id,name_en,slug,price,compare_price,product_images(image_url,sort_order)').in('id', packageIds);
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const packages = usePackageProducts(
    packageIds.flatMap((pid) => packageRows.filter((r) => r.id === pid)).map((r) => ({ ...r, price: Number(r.price), compare_price: r.compare_price == null ? null : Number(r.compare_price), images: [...(r.product_images || [])].sort((a, b) => a.sort_order - b.sort_order) })),
    meta?.product_id,
  );
  const product = realProduct || MOCK_PRODUCT;

  const commit = useCallback((fn: (c: PageContent) => PageContent) => { setH((cur) => (cur ? hist.push(cur, fn(cur.present)) : cur)); setDirty(true); }, []);
  const undo = () => { setH((c) => (c ? hist.undo(c) : c)); setDirty(true); };
  const redo = () => { setH((c) => (c ? hist.redo(c) : c)); setDirty(true); };

  const save = useMutation({
    mutationFn: async (over?: Partial<LandingPage>) => {
      if (!meta || !content) throw new Error('Not loaded');
      const res = await landingApi.save({ ...meta, ...over, content, custom_html: html, custom_css: css } as any);
      return res.page;
    },
    onSuccess: (p) => { if (p.slug) showAddress(`/admin/landing-pages/${encodeURIComponent(p.slug)}`); setMeta((m) => (m ? { ...m, status: p.status, slug: p.slug, updated_at: p.updated_at, publish_at: p.publish_at } : m)); setDirty(false); setPublishOpen(false); toast.success(p.status === 'published' ? 'Saved and live' : p.status === 'scheduled' ? 'Scheduled' : 'Saved'); },
    onError: (e: Error) => toast.error(e.message),
  });

  // --- selection helpers
  const node = useMemo(() => {
    if (!content || !selected) return null;
    const w = findWidget(content, selected); if (w) return { kind: 'widget' as const, n: w.widget };
    const c = findColumn(content, selected); if (c) return { kind: 'column' as const, n: c.column };
    const s = findSection(content, selected); if (s) return { kind: 'section' as const, n: s };
    return null;
  }, [content, selected]);

  const selectedSection = useMemo(() => (content && selected ? sectionOf(content, selected) : null), [content, selected]);

  const addWidget = (type: WidgetType, colId?: string, index?: number) => {
    const w = newWidget(type);
    commit((c) => {
      let col = colId, at = index;
      if (!col && selected) {
        const k = kindOf(c, selected);
        if (k === 'widget') { const f = findWidget(c, selected)!; col = f.column.id; at = f.index + 1; }
        else if (k === 'column') col = selected;
        else if (k === 'section') col = findSection(c, selected)!.columns[0].id;
      }
      if (!col) { const s = newSection([12]); s.columns[0].widgets.push(w); return addSection(c, s); }
      return insertWidget(c, col, at ?? 9999, w);
    });
    setSelected(w.id);
  };
  const addSectionLayout = (spans: number[]) => {
    const s = newSection(spans);
    commit((c) => addSection(c, s, selected ? sectionOf(c, selected)?.id : null));
    setSelected(s.id);
  };

  const onAction = (nodeId: string, a: 'up' | 'down' | 'dup' | 'del') => {
    if (a === 'del') { commit((c) => removeNode(c, nodeId)); setSelected(null); return; }
    if (a === 'dup') { let nid = nodeId; commit((c) => { const r = duplicateNode(c, nodeId); nid = r.newId; return r.content; }); setTimeout(() => setSelected(nid), 0); return; }
    commit((c) => moveNode(c, nodeId, a));
  };

  const hooks = useMemo(() => ({
    selected,
    onSelect: (i: string) => setSelected(i),
    onText: (wid: string, path: string, v: string) => commit((c) => setProps(c, wid, path, v)),
    onAction,
    onDrop: (colId: string, index: number, d: any) => {
      if (d.kind === 'new') { const w = newWidget(d.type); commit((c) => insertWidget(c, colId, index, w)); setSelected(w.id); }
      else if (d.kind === 'move' && content && kindOf(content, d.id) === 'widget') commit((c) => moveWidget(c, d.id, colId, index));
    },
  }), [selected, content]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- keyboard
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true],select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save.mutate(undefined); return; }
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); onAction(selected, 'del'); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (isLoading || !meta || !content || !h) return <div className="flex h-screen items-center justify-center">{error ? <p className="text-destructive">{(error as Error).message}</p> : <Loader2 className="h-8 w-8 animate-spin" />}</div>;

  const theme = content.theme;
  const setTheme = (patch: Partial<LandingTheme>) => commit((c) => ({ ...c, theme: { ...c.theme, ...patch } }));
  const htmlMode = meta.mode === 'html';
  const dev = DEVICES[device];
  const zoom = Math.min(1, Math.max(0.3, (canvasW - 32) / dev.w));

  // ---------- left panel
  const leftPanel = (
    <Tabs defaultValue="add" className="flex min-h-0 flex-1 flex-col">
      <TabsList className={`m-2 grid ${ai?.enabled ? 'grid-cols-4' : 'grid-cols-3'}`}><TabsTrigger value="add">Add</TabsTrigger><TabsTrigger value="layers">Layers</TabsTrigger><TabsTrigger value="page">Page</TabsTrigger>{ai?.enabled && <TabsTrigger value="ai">AI</TabsTrigger>}</TabsList>
      <TabsContent value="add" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6">
        {PALETTE.map((g) => (
          <div key={g.group}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.group}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {g.types.map((t) => { const I = LP_ICONS[WICON[t]]; return (
                <button key={t} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData('text/lp', JSON.stringify({ kind: 'new', type: t })); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => { addWidget(t); setLeftOpen(false); }} className="flex flex-col items-center gap-1 rounded-lg border bg-card p-2 text-[11px] leading-tight hover:border-primary hover:bg-accent">
                  <I className="h-5 w-5" />{WIDGET_LABELS[t]}
                </button>); })}
            </div>
          </div>
        ))}
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">New section</p>
          <div className="grid grid-cols-2 gap-1.5">
            {SECTION_LAYOUTS.map((s) => (
              <button key={s.join('-')} type="button" onClick={() => { addSectionLayout(s); setLeftOpen(false); }} className="rounded-lg border bg-card p-2 hover:border-primary hover:bg-accent">
                <div className="flex h-6 gap-1">{s.map((n, i) => <span key={i} className="rounded-sm bg-primary/25" style={{ flex: n }} />)}</div>
              </button>))}
          </div>
        </div>
        <BlocksPanel canSave={canManage} selectedSection={selectedSection} onInsert={(sec) => { const f = freshSection(sec); commit((c) => addSection(c, f, selected ? sectionOf(c, selected)?.id : null)); setSelected(f.id); setLeftOpen(false); }} />
        <p className="text-xs text-muted-foreground">Click to add after the selected item, or drag a widget onto the page. Click any text on the page to type directly.</p>
      </TabsContent>
      {ai?.enabled && <TabsContent value="ai" className="min-h-0 flex-1 overflow-y-auto px-3 pb-6"><AiAssistant content={content} selected={selected} onApply={commit} /></TabsContent>}
      <TabsContent value="layers" className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {content.sections.map((s, si) => (
          <div key={s.id} className="mb-1">
            <button type="button" onClick={() => setSelected(s.id)} className={`flex w-full items-center gap-1 rounded px-2 py-1 text-left text-xs font-semibold ${selected === s.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}><Layers className="h-3 w-3" />{s.name || `Section ${si + 1}`}</button>
            {s.columns.map((c, ci) => (
              <div key={c.id} className="ml-3 border-l pl-2">
                <button type="button" onClick={() => setSelected(c.id)} className={`block w-full rounded px-2 py-0.5 text-left text-[11px] text-muted-foreground ${selected === c.id ? 'bg-primary/15 text-foreground' : 'hover:bg-accent'}`}>Column {ci + 1} · {c.span}/12</button>
                {c.widgets.map((w) => (
                  <button key={w.id} type="button" onClick={() => setSelected(w.id)} className={`ml-3 block w-[calc(100%-12px)] truncate rounded px-2 py-0.5 text-left text-xs ${selected === w.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}>
                    {WIDGET_LABELS[w.type]}{typeof w.props.text === 'string' && w.props.text ? ` · ${w.props.text.slice(0, 22)}` : ''}</button>))}
              </div>))}
          </div>))}
      </TabsContent>
      <TabsContent value="page" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-6">
        <Row label="Page name"><Input value={meta.title} onChange={(e) => { setMeta({ ...meta, title: e.target.value }); setDirty(true); }} className="h-8 text-sm" /></Row>
        <Row label="URL"><div className="flex items-center gap-1 text-xs text-muted-foreground">/lp/<Input value={meta.slug} onChange={(e) => { setMeta({ ...meta, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') }); setDirty(true); }} className="h-8 text-sm" /></div></Row>
        <Row label="Product"><Select value={meta.product_id || ''} onValueChange={(v) => { setMeta({ ...meta, product_id: v }); setDirty(true); }}><SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Choose a product" /></SelectTrigger><SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en}</SelectItem>)}</SelectContent></Select></Row>
        {meta.product_id && products.length > 1 && (
          <div className="space-y-1.5 rounded-lg border p-2"><p className="text-xs font-semibold">আরও প্রোডাক্ট (ক্রেতা যেকোনো একটা বাছবেন)</p>
            {products.filter((p) => p.id !== meta.product_id).map((p) => {
              const on = !!content.productIds?.includes(p.id);
              return (
                <label key={p.id} className="flex cursor-pointer items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={on} onChange={() => commit((c) => ({ ...c, productIds: on ? (c.productIds || []).filter((x) => x !== p.id) : [...(c.productIds || []), p.id] }))} />
                  <span>{p.name_en}</span>
                </label>);
            })}
            <p className="text-[11px] text-muted-foreground">উপরের Product আগে থেকে বাছাই থাকবে। টিক দেওয়া ক্রমে বাকিগুলো দেখাবে।</p>
          </div>)}
        <div className="space-y-2 rounded-lg border p-2"><p className="text-xs font-semibold">Colours and style</p>
          {(['accent', 'accentText', 'bg', 'surface', 'text', 'muted', 'deep'] as const).map((k) => (<Row key={k} label={{ accent: 'Accent (buttons, price)', accentText: 'Text on accent', bg: 'Page background', surface: 'Card background', text: 'Main text', muted: 'Secondary text', deep: 'Deep colour' }[k]}><ColorField theme={theme} value={theme[k]} onChange={(v) => v && setTheme({ [k]: v })} /></Row>))}
          <Row label="Font"><Select value={theme.font} onValueChange={(v) => setTheme({ font: v as any })}><SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger><SelectContent>{FONT_OPTIONS.map(([v, l]) => <SelectItem key={v} value={v} style={{ fontFamily: FONT_STACKS[v] }}>{l}</SelectItem>)}</SelectContent></Select></Row>
          <Row label="Corner roundness"><NumField value={theme.radius} onChange={(v) => setTheme({ radius: v ?? 0 })} max={40} /></Row></div>
        <div className="space-y-2 rounded-lg border p-2"><p className="text-xs font-semibold">Page background</p>
          <Row label="Image (optional, over the colour above)"><ImageField value={content.pageStyle?.bgImage || ''} onChange={(v) => commit((c) => ({ ...c, pageStyle: { ...c.pageStyle, bgImage: v || undefined } }))} /></Row>
          <Gradient s={content.pageStyle || {}} theme={theme} setStyle={(p) => commit((c) => ({ ...c, pageStyle: { ...c.pageStyle, ...p } }))} /></div>
        <div className="space-y-2 rounded-lg border p-2"><p className="text-xs font-semibold">Search and sharing</p>
          <Row label="SEO title"><Input value={meta.seo_title || ''} onChange={(e) => { setMeta({ ...meta, seo_title: e.target.value }); setDirty(true); }} className="h-8 text-sm" /></Row>
          <Row label="SEO description"><Textarea value={meta.seo_description || ''} onChange={(e) => { setMeta({ ...meta, seo_description: e.target.value }); setDirty(true); }} rows={2} className="text-sm" /></Row>
          <div className="flex items-center justify-between"><span className="text-xs">Hide from search engines</span><Switch checked={meta.noindex} onCheckedChange={(v) => { setMeta({ ...meta, noindex: v }); setDirty(true); }} /></div></div>
        <div className="space-y-2 rounded-lg border p-2"><p className="text-xs font-semibold">Start over with a template</p>
          <Select value="" onValueChange={(k) => { if (confirm('Replace all sections with this template? You can undo with Ctrl+Z.')) { commit((c) => ({ ...contentFromTemplate(k), productIds: c.productIds })); setSelected(null); setMeta((m) => (m ? { ...m, template_key: k } : m)); } }}>
            <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Pick a template…" /></SelectTrigger><SelectContent>{TEMPLATES.map((t) => <SelectItem key={t.key} value={t.key}>{t.name}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 rounded-lg border p-2"><p className="text-xs font-semibold">Custom CSS (advanced)</p>
          <Textarea value={css} onChange={(e) => { setCss(e.target.value); setDirty(true); }} rows={4} spellCheck={false} className="font-mono text-xs" placeholder=".lp h1 { letter-spacing: -1px }" />
          <p className="text-xs text-muted-foreground">Applies to this page only. Imports and scripts are removed when saved.</p></div>
        <div className="space-y-2 rounded-lg border p-2"><div className="flex items-center justify-between"><span className="text-xs font-semibold">Paste your own HTML instead</span>
          <Switch checked={htmlMode} onCheckedChange={(v) => { setMeta({ ...meta, mode: v ? 'html' : 'builder' }); setDirty(true); if (v && !html) setHtml('<section style="font-family:sans-serif;padding:48px 20px;text-align:center"><h1>Your headline</h1><p>Paste the page HTML from your AI tool here.</p><a href="#order" data-order style="display:inline-block;background:#16a34a;color:#fff;padding:14px 28px;border-radius:12px;text-decoration:none">Order now</a></section>'); }} /></div>
          <p className="text-xs text-muted-foreground">Paste a full page made with any AI tool. It runs in a safe frame; the order form is added under it automatically. Buttons with <code>data-order</code> or a link to <code>#order</code> scroll to the form.</p></div>
      </TabsContent>
    </Tabs>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-muted/40">
      {/* top bar */}
      <div className="flex h-12 flex-none items-center gap-1.5 border-b bg-background px-2">
        <Button variant="ghost" size="icon" onClick={() => { if (!dirty || confirm('Leave without saving?')) nav('/admin/landing-pages'); }} title="Back"><ArrowLeft className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setLeftOpen(true)} title="Tools"><PanelLeft className="h-4 w-4" /></Button>
        <span className="hidden max-w-[220px] truncate text-sm font-semibold sm:block">{meta.title}</span>
        <div className="mx-auto flex items-center gap-1">
          {(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map((k) => { const I = DEVICES[k].icon; return <Button key={k} size="icon" variant={device === k ? 'default' : 'ghost'} className={k === 'tablet' ? 'hidden h-8 w-8 sm:inline-flex' : 'h-8 w-8'} title={DEVICES[k].label} onClick={() => setDevice(k)}><I className="h-4 w-4" /></Button>; })}
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={undo} disabled={!h.past.length} title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={redo} disabled={!h.future.length} title="Redo"><Redo2 className="h-4 w-4" /></Button>
        </div>
        <Button size="sm" variant="outline" asChild className="hidden sm:inline-flex"><a href={`${getPublicOrigin()}/lp/${meta.slug}`} target="_blank" rel="noreferrer"><Eye className="mr-1 h-4 w-4" />View</a></Button>
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 sm:mr-1" />}<span className="sr-only sm:not-sr-only">Save</span>{dirty ? ' •' : ''}</Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" title="Version history" onClick={() => setHistoryOpen(true)}><HistoryIcon className="h-4 w-4" /></Button>
        {canManage && (meta.status === 'published' || meta.status === 'scheduled'
          ? <Button size="sm" disabled={save.isPending} variant="secondary" onClick={() => save.mutate({ status: 'draft', publish_at: null })}><EyeOff className="h-4 w-4 sm:mr-1" /><span className="sr-only sm:not-sr-only">{meta.status === 'scheduled' ? 'Cancel schedule' : 'Unpublish'}</span></Button>
          : <Button size="sm" disabled={save.isPending} onClick={() => setPublishOpen(true)}>Publish</Button>)}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* left */}
        {leftOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setLeftOpen(false)} />}
        <aside className={`${leftOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-72 flex-col border-r bg-background shadow-xl lg:static lg:flex lg:w-72 lg:shadow-none`}>
          <div className="flex items-center justify-between border-b px-3 py-2 lg:hidden"><span className="text-sm font-semibold">Tools</span><Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setLeftOpen(false)}><X className="h-4 w-4" /></Button></div>
          {leftPanel}
        </aside>

        {/* canvas */}
        <main ref={mainRef} className="min-w-0 flex-1 overflow-auto p-2 sm:p-4" onClick={() => setSelected(null)}>
          {htmlMode ? (
            <div className="mx-auto max-w-3xl space-y-2 rounded-xl border bg-background p-4">
              <p className="text-sm font-semibold">Custom HTML page</p>
              <Textarea value={html} onChange={(e) => { setHtml(e.target.value); setDirty(true); }} rows={26} className="font-mono text-xs" spellCheck={false} />
              <p className="text-xs text-muted-foreground">Save, then press View to see it live with the order form under it. Switch off “Paste your own HTML” in the Page tab to go back to the builder.</p>
            </div>
          ) : (
            <div className="mx-auto overflow-hidden rounded-lg bg-white shadow-lg" style={{ width: dev.w, zoom: zoom, transition: 'width .2s' } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
              <div onClick={() => setSelected(null)}>
                <Render content={content} product={product} edit={hooks} checkout={(w) => <InlineOrder product={packages.selected ?? realProduct ?? null} theme={theme} opts={w.props} packages={packages.options} />} />
              </div>
              {content.sections.length === 0 && <div className="p-16 text-center text-sm text-muted-foreground">Empty page. Add a section from the left, or pick a template in the Page tab.</div>}
              <div className="flex justify-center p-4"><Button size="sm" variant="outline" onClick={() => addSectionLayout([12])}><Plus className="mr-1 h-4 w-4" />Add section</Button></div>
            </div>
          )}
        </main>

        {/* right */}
        {node && !htmlMode && (
          <aside className="fixed inset-x-0 bottom-0 z-40 flex h-[58vh] flex-col rounded-t-2xl border-t bg-background shadow-2xl lg:static lg:h-auto lg:w-80 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none">
            <div className="flex justify-end lg:hidden"><Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setSelected(null)}><X className="h-4 w-4" /></Button></div>
            {ai?.enabled && node.kind === 'widget' && ['heading', 'text', 'button'].includes((node.n as Widget).type) && typeof (node.n as Widget).props.text === 'string' && (
              <AiRewrite text={(node.n as Widget).props.text} productId={meta.product_id} onText={(v) => commit((c) => setProps(c, node.n.id, 'text', v))} />)}
            <Inspector node={node} theme={theme}
              setProp={(p, v) => commit((c) => setProps(c, node.n.id, p, v))}
              style={effectiveStyle(node.n.style, device)} device={device}
              hasOverride={device !== 'desktop' && !!(device === 'tablet' ? node.n.style.t : node.n.style.m)}
              onReset={() => commit((c) => resetDevice(c, node.n.id, device))}
              setStyle={(patch: Partial<Style>) => commit((c) => patchStyleFor(c, node.n.id, patch, device))}
              setNode={(patch) => commit((c) => patchNode(c, node.n.id, patch))}
              setSpans={(spans) => commit((c) => setColumnSpans(c, node.kind === 'section' ? node.n.id : sectionOf(c, node.n.id)!.id, spans))} />
          </aside>
        )}
      </div>
      <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} busy={save.isPending}
        items={auditPage(content, { product_id: meta.product_id, seo_title: meta.seo_title, seo_description: meta.seo_description, mode: meta.mode })}
        onPublish={(status, publishAt) => save.mutate({ status, publish_at: publishAt ?? null })} />
      <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} pageId={meta.id}
        onRestore={(r) => { commit(() => r.content); setHtml(r.custom_html || ''); setCss(r.custom_css || ''); setSelected(null); }} />
    </div>
  );
}
