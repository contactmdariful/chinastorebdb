import { toast } from 'sonner';
import { FONT_OPTIONS } from '@/lib/lp/fonts';
import { useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Column, Device, LandingTheme, Section, Style, Widget } from '@/lib/lp/model';
import { WIDGET_LABELS } from '@/lib/lp/model';
import { ColorField, IconField, ImageField, NumField, Row, Seg, VideoUpload } from './fields';
import { replayAnim, tokenColor } from '../v2/Render';

export interface InspectorProps {
  node: { kind: 'section'; n: Section } | { kind: 'column'; n: Column } | { kind: 'widget'; n: Widget };
  /** The style as the current device shows it (base + that device's own overrides). */
  style: Style;
  device: Device;
  hasOverride: boolean;
  onReset: () => void;
  theme: LandingTheme;
  setProp: (path: string, v: unknown) => void;
  setStyle: (patch: Partial<Style>) => void;
  setNode: (patch: Record<string, unknown>) => void;
  setSpans: (spans: number[]) => void;
}

const tokenHex = (v: string, t: LandingTheme) => tokenColor(v, t) || v;
const SEL = ({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) => (
  <Select value={value} onValueChange={onChange}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent>{options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
);
const Text = ({ v, on, long, ph }: { v: any; on: (v: string) => void; long?: boolean; ph?: string }) => long
  ? <Textarea value={v ?? ''} onChange={(e) => on(e.target.value)} rows={3} placeholder={ph} className="text-sm" />
  : <Input value={v ?? ''} onChange={(e) => on(e.target.value)} placeholder={ph} className="h-8 text-sm" />;

function List({ items, onChange, render, blank, label }: { items: any[]; onChange: (a: any[]) => void; render: (it: any, set: (patch: any) => void) => React.ReactNode; blank: any; label: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="space-y-1.5 rounded-md border p-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{label} {i + 1}</span><Button type="button" size="icon" variant="ghost" className="h-6 w-6" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-3 w-3" /></Button></div>
          {render(it, (patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x))))}
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" className="h-8 w-full text-xs" onClick={() => onChange([...items, { ...blank }])}><Plus className="mr-1 h-3 w-3" />Add</Button>
    </div>
  );
}

function WidgetContent({ w, theme, setProp }: { w: Widget; theme: LandingTheme; setProp: (p: string, v: unknown) => void }) {
  const p = w.props;
  switch (w.type) {
    case 'heading': return <><Row label="Text"><Text v={p.text} on={(v) => setProp('text', v)} long /></Row><Row label="Level"><SEL value={p.tag || 'h2'} onChange={(v) => setProp('tag', v)} options={[['h1', 'H1 (page title)'], ['h2', 'H2 (section)'], ['h3', 'H3 (small)']]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Highlight shape behind the words</span><Switch checked={!!p.hl} onCheckedChange={(v) => setProp('hl', v)} /></div>
      {p.hl && <div className="flex items-center justify-between"><span className="text-xs">Keep on one line on phones</span><Switch checked={!!p.nowrapM} onCheckedChange={(v) => setProp('nowrapM', v)} /></div>}</>;
    case 'text': return <Row label="Text (use **stars** for bold)"><Text v={p.text} on={(v) => setProp('text', v)} long /></Row>;
    case 'image': return <><Row label="Image"><ImageField value={p.src || ''} onChange={(v) => setProp('src', v)} /></Row>{p.hint && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{p.hint}</p>}<Row label="Alt text"><Text v={p.alt} on={(v) => setProp('alt', v)} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Tap to view full screen</span><Switch checked={!!p.zoom} onCheckedChange={(v) => setProp('zoom', v)} /></div>
      <Row label="Fit"><Seg value={p.fit || (p.frame ? 'contain' : 'cover')} onChange={(v) => setProp('fit', v || 'cover')} options={[{ v: 'cover', label: 'Fill' }, { v: 'contain', label: 'Whole photo' }]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Soft frame with caption</span><Switch checked={!!p.frame} onCheckedChange={(v) => setProp('frame', v)} /></div>
      {p.frame && <><Row label="Caption"><Text v={p.caption} on={(v) => setProp('caption', v)} /></Row>
        <div className="flex items-center justify-between"><span className="text-xs">Decorative ring</span><Switch checked={p.orbit !== false} onCheckedChange={(v) => setProp('orbit', v)} /></div>
        <Row label="Largest photo height (px)"><NumField value={p.frameH} onChange={(v) => setProp('frameH', v)} min={200} max={900} placeholder="485" /></Row></>}</>;
    case 'video': return <><Row label="Video link (YouTube, Facebook, Vimeo or .mp4)"><Text v={p.url} on={(v) => setProp('url', v)} ph="https://youtube.com/watch?v=…" /></Row>
      <VideoUpload onChange={(v) => setProp('url', v)} />
      <Row label="Video shape"><SEL value={p.shape || 'auto'} onChange={(v) => setProp('shape', v)} options={[['auto', 'Automatic (follows the video)'], ['16/9', 'Wide 16:9'], ['1/1', 'Square 1:1'], ['4/5', 'Portrait 4:5'], ['9/16', 'Tall 9:16 (Shorts)']]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Autoplay when it comes into view (YouTube or .mp4)</span><Switch checked={!!p.autoplay} onCheckedChange={(v) => setProp('autoplay', v)} /></div>
      <p className="text-[11px] text-muted-foreground">Plays with sound. If the phone or browser blocks sound, it plays muted and shows a "turn sound on" button. Autoplay shows on the live page, not in this editor.</p>
      <div className="flex items-center justify-between"><span className="text-xs">Repeat</span><Switch checked={!!p.loop} onCheckedChange={(v) => setProp('loop', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Premium frame</span><Switch checked={!!p.framed} onCheckedChange={(v) => setProp('framed', v)} /></div>
      {p.framed && <Row label="Caption under the video"><Text v={p.caption} on={(v) => setProp('caption', v)} /></Row>}</>;
    case 'button': return <>
      <Row label="Label"><Text v={p.text} on={(v) => setProp('text', v)} /></Row>
      <Row label="Icon"><IconField value={p.icon} onChange={(v) => setProp('icon', v)} /></Row>
      <Row label="When tapped"><SEL value={p.action || 'order'} onChange={(v) => setProp('action', v)} options={[['order', 'Scroll to the order form'], ['link', 'Open a link'], ['call', 'Call a phone number'], ['whatsapp', 'Open WhatsApp']]} /></Row>
      {(p.action === 'link' || p.action === 'call' || p.action === 'whatsapp') && <Row label={p.action === 'link' ? 'URL' : 'Phone number'}><Text v={p.href} on={(v) => setProp('href', v)} /></Row>}
      <Row label="Look"><Seg value={p.variant || 'solid'} onChange={(v) => setProp('variant', v || 'solid')} options={[{ v: 'solid', label: 'Solid' }, { v: 'outline', label: 'Outline' }]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Full width</span><Switch checked={!!p.full} onCheckedChange={(v) => setProp('full', v)} /></div>
      <Row label="Small note beside the button (optional)"><Text v={p.note ?? ''} on={(v) => setProp('note', v)} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Rounded pill shape</span><Switch checked={!!p.pill} onCheckedChange={(v) => setProp('pill', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Attention animation (pulse, ring, shine)</span><Switch checked={!!p.attn} onCheckedChange={(v) => setProp('attn', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Icon after the label</span><Switch checked={!!p.iconRight} onCheckedChange={(v) => setProp('iconRight', v)} /></div></>;
    case 'badge': return <><Row label="Text"><Text v={p.text} on={(v) => setProp('text', v)} /></Row><Row label="Icon"><IconField value={p.icon} onChange={(v) => setProp('icon', v)} /></Row>
      <Row label="Background"><ColorField value={p.bgColor} onChange={(v) => setProp('bgColor', v)} theme={theme} /></Row><Row label="Text colour"><ColorField value={p.color} onChange={(v) => setProp('color', v)} theme={theme} /></Row></>;
    case 'icon-box': return <><Row label="Icon"><IconField value={p.icon} onChange={(v) => setProp('icon', v)} /></Row><Row label="Title"><Text v={p.title} on={(v) => setProp('title', v)} /></Row><Row label="Text"><Text v={p.text} on={(v) => setProp('text', v)} long /></Row>
      <Row label="Layout"><Seg value={p.layout || 'stack'} onChange={(v) => setProp('layout', v || 'stack')} options={[{ v: 'stack', label: 'Icon on top' }, { v: 'row', label: 'Icon beside' }]} /></Row>
      <Row label="Icon size"><NumField value={p.iconSize} onChange={(v) => setProp('iconSize', v)} min={14} max={80} placeholder="28" /></Row>
      <Row label="Icon colour"><ColorField value={p.iconColor} onChange={(v) => setProp('iconColor', v)} theme={theme} /></Row>
      <Row label="Icon background"><ColorField value={p.iconBg} onChange={(v) => setProp('iconBg', v)} theme={theme} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Round icon background</span><Switch checked={p.round !== false} onCheckedChange={(v) => setProp('round', v)} /></div></>;
    case 'icon-list': return <><Row label="Default icon"><IconField value={p.icon} onChange={(v) => setProp('icon', v)} /></Row><Row label="Icon colour"><ColorField value={p.iconColor} onChange={(v) => setProp('iconColor', v)} theme={theme} /></Row>
      <Row label="Points"><List label="Point" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ text: 'New point' }} render={(it, set) => <><Text v={it.text} on={(v) => set({ text: v })} /><IconField value={it.icon || p.icon} onChange={(v) => set({ icon: v })} /></>} /></Row></>;
    case 'gallery': return <><div className="flex items-center justify-between"><span className="text-xs">Tap a photo to view full screen</span><Switch checked={p.zoom !== false} onCheckedChange={(v) => setProp('zoom', v)} /></div><Row label="Images"><List label="Image" items={(p.images || []).map((x: string) => ({ s: x }))} onChange={(a) => setProp('images', a.map((x) => x.s))} blank={{ s: '{img0}' }} render={(it, set) => <ImageField compact value={it.s} onChange={(v) => set({ s: v })} />} /></Row></>;
    case 'slider': return <>
      <Row label="Slides"><List label="Slide" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ image: '{img0}', caption: '' }} render={(it, set) => <><ImageField value={it.image || ''} onChange={(v) => set({ image: v })} /><Text v={it.caption} on={(v) => set({ caption: v })} ph="Caption (optional)" /><Text v={it.link} on={(v) => set({ link: v })} ph="Link when tapped (optional)" /></>} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Autoplay</span><Switch checked={!!p.autoplay} onCheckedChange={(v) => setProp('autoplay', v)} /></div>
      {p.autoplay && <Row label="Seconds per slide"><NumField value={p.interval} onChange={(v) => setProp('interval', v ?? 4)} min={2} max={30} placeholder="4" /></Row>}
      <div className="flex items-center justify-between"><span className="text-xs">Arrows</span><Switch checked={p.arrows !== false} onCheckedChange={(v) => setProp('arrows', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Dots</span><Switch checked={p.dots !== false} onCheckedChange={(v) => setProp('dots', v)} /></div>
      <Row label="Gap between slides"><NumField value={p.gap} onChange={(v) => setProp('gap', v ?? 12)} max={60} placeholder="12" /></Row>
      <Row label="Image corner radius"><NumField value={p.radius} onChange={(v) => setProp('radius', v ?? 14)} max={60} placeholder="14" /></Row>
      <p className="text-xs text-muted-foreground">How many slides show at once is set in the Style tab, separately for desktop, tablet and mobile.</p></>;
    case 'reviews': return <>
      <Row label="Layout"><Seg value={p.layout || 'slider'} onChange={(v) => setProp('layout', v || 'slider')} options={[{ v: 'slider', label: 'Slider' }, { v: 'grid', label: 'Grid' }]} /></Row>
      <Row label="Card style"><Seg value={p.card || 'classic'} onChange={(v) => setProp('card', v || 'classic')} options={[{ v: 'classic', label: 'Photo on top' }, { v: 'compact', label: 'Round photo beside' }]} /></Row>
      <Row label="Reviews"><List label="Review" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ name: 'Customer', place: 'Dhaka', text: 'What the customer said.', stars: 5 }}
        render={(it, set) => <><Text v={it.name} on={(v) => set({ name: v })} ph="Name" /><Text v={it.place} on={(v) => set({ place: v })} ph="Place" /><Text v={it.text} on={(v) => set({ text: v })} long ph="Review" />
          <Seg value={it.stars || 5} onChange={(v) => set({ stars: v || 5 })} options={[1, 2, 3, 4, 5].map((n) => ({ v: n, label: `${n}★` }))} />
          <Row label="Customer photo"><ImageField value={it.image || ''} onChange={(v) => set({ image: v })} /></Row><Row label="Review picture / screenshot (optional)"><ImageField value={it.photo || ''} onChange={(v) => set({ photo: v })} /></Row></>} /></Row>
      {(p.layout || 'slider') === 'slider' && <><div className="flex items-center justify-between"><span className="text-xs">Autoplay</span><Switch checked={!!p.autoplay} onCheckedChange={(v) => setProp('autoplay', v)} /></div>
        <div className="flex items-center justify-between"><span className="text-xs">Arrows</span><Switch checked={p.arrows !== false} onCheckedChange={(v) => setProp('arrows', v)} /></div>
        <div className="flex items-center justify-between"><span className="text-xs">Dots</span><Switch checked={p.dots !== false} onCheckedChange={(v) => setProp('dots', v)} /></div></>}
      <p className="text-xs text-muted-foreground">Cards per row: Style tab, per device.</p></>;
    case 'marquee': return <><Row label="Items"><List label="Item" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ text: 'New text' }} render={(it, set) => <Text v={it.text} on={(v) => set({ text: v })} />} /></Row>
      <Row label="Separator"><Text v={p.sep ?? '✦'} on={(v) => setProp('sep', v)} /></Row><Row label="Seconds for one loop (smaller = faster)"><NumField value={p.speed} onChange={(v) => setProp('speed', v ?? 24)} min={4} max={120} placeholder="24" /></Row></>;
    case 'counter': return <>
      <Row label="Numbers"><List label="Number" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ value: 100, suffix: '+', label: 'Label' }} render={(it, set) => <>
        <Row label="Number"><NumField value={it.value} onChange={(v) => set({ value: v ?? 0 })} min={0} max={100000000} placeholder="5000" /></Row>
        <div className="grid grid-cols-2 gap-1"><Text v={it.prefix ?? ''} on={(v) => set({ prefix: v })} ph="Before (৳)" /><Text v={it.suffix ?? ''} on={(v) => set({ suffix: v })} ph="After (+, %)" /></div>
        <Text v={it.label} on={(v) => set({ label: v })} ph="Label" /></>} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">English digits (1,2,3)</span><Switch checked={!!p.en} onCheckedChange={(v) => setProp('en', v)} /></div>
      <p className="text-xs text-muted-foreground">Counts up once when it scrolls into view on the live page.</p></>;
    case 'steps': return <>
      <Row label="Direction"><Seg value={p.dir || 'row'} onChange={(v) => setProp('dir', v || 'row')} options={[{ v: 'row', label: 'Side by side' }, { v: 'stack', label: 'Vertical timeline' }]} /></Row>
      <Row label="Steps"><List label="Step" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ icon: '', title: 'Step title', text: 'Short description.' }} render={(it, set) => <>
        <Text v={it.title} on={(v) => set({ title: v })} ph="Title" /><Text v={it.text} on={(v) => set({ text: v })} long ph="Description" /><Row label="Icon (empty = number)"><IconField value={it.icon} onChange={(v) => set({ icon: v })} /></Row></>} /></Row></>;
    case 'tabs': return <Row label="Tabs"><List label="Tab" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ label: 'Tab', title: 'Title', text: 'Text', image: '' }} render={(it, set) => <>
      <Text v={it.label} on={(v) => set({ label: v })} ph="Tab name" /><Text v={it.title} on={(v) => set({ title: v })} ph="Title" /><Text v={it.text} on={(v) => set({ text: v })} long ph="Text" />
      <Row label="Picture (optional)"><ImageField value={it.image || ''} onChange={(v) => set({ image: v })} /></Row></>} /></Row>;
    case 'popup': return <>
      <Row label="Shows"><SEL value={p.trigger || 'time'} onChange={(v) => setProp('trigger', v)} options={[['time', 'After a few seconds'], ['scroll', 'When the visitor scrolled 60%'], ['exit', 'When the mouse leaves the page (phones: after the delay)']]} /></Row>
      {(p.trigger || 'time') === 'time' && <Row label="Seconds"><NumField value={p.delay} onChange={(v) => setProp('delay', v ?? 12)} min={1} max={300} placeholder="12" /></Row>}
      <Row label="Title"><Text v={p.title} on={(v) => setProp('title', v)} /></Row><Row label="Text"><Text v={p.text} on={(v) => setProp('text', v)} long /></Row>
      <Row label="Button label (goes to the order form)"><Text v={p.button} on={(v) => setProp('button', v)} /></Row>
      <Row label="Picture (optional)"><ImageField value={p.image || ''} onChange={(v) => setProp('image', v)} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Show only once per visit</span><Switch checked={p.once !== false} onCheckedChange={(v) => setProp('once', v)} /></div>
      <p className="text-xs text-muted-foreground">Shows on the live page only. Closes with × , Esc, or the dark area.</p></>;
    case 'vreviews': return <>
      <Row label="Layout"><Seg value={p.layout || 'slider'} onChange={(v) => setProp('layout', v || 'slider')} options={[{ v: 'slider', label: 'Slider' }, { v: 'grid', label: 'Grid' }]} /></Row>
      <Row label="Video shape"><SEL value={p.shape || '9/16'} onChange={(v) => setProp('shape', v)} options={[['9/16', 'Tall 9:16 (Reels / Shorts)'], ['4/5', 'Portrait 4:5'], ['1/1', 'Square'], ['16/9', 'Wide 16:9']]} /></Row>
      <Row label="Videos"><List label="Video" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ url: '', name: 'Customer', text: '', poster: '' }} render={(it, set) => <>
        <Text v={it.url} on={(v) => set({ url: v })} ph="YouTube / Facebook / .mp4 link" /><Text v={it.name} on={(v) => set({ name: v })} ph="Customer name" /><Text v={it.text} on={(v) => set({ text: v })} long ph="What they said (optional)" />
        <Row label="Cover picture (optional; YouTube adds one itself)"><ImageField value={it.poster || ''} onChange={(v) => set({ poster: v })} /></Row></>} /></Row>
      <p className="text-xs text-muted-foreground">The video loads only when a visitor taps play, so the page stays fast. Use real customer videos only.</p></>;
    case 'stockbar': return <><Row label="Text"><Text v={p.text} on={(v) => setProp('text', v)} /></Row><div className="flex items-center justify-between"><span className="text-xs">Animated gauge with end labels</span><Switch checked={p.variant === 'gauge'} onCheckedChange={(v) => setProp('variant', v ? 'gauge' : undefined)} /></div>{p.variant === 'gauge' && <><Row label="Left label"><Text v={p.left ?? ''} on={(v) => setProp('left', v)} /></Row><Row label="Right label"><Text v={p.right ?? ''} on={(v) => setProp('right', v)} /></Row></>}<Row label="Bar fill (%)"><NumField value={p.percent} onChange={(v) => setProp('percent', v ?? 70)} min={3} max={100} placeholder="70" /></Row></>;
    case 'table': return <Row label="Rows"><List label="Row" items={p.rows || []} onChange={(a) => setProp('rows', a)} blank={{ a: 'Label', b: 'Value' }} render={(it, set) => <><Text v={it.a} on={(v) => set({ a: v })} ph="Label" /><Text v={it.b} on={(v) => set({ b: v })} ph="Value" /></>} /></Row>;
    case 'review': return <><Row label="Review"><Text v={p.text} on={(v) => setProp('text', v)} long /></Row><Row label="Name"><Text v={p.name} on={(v) => setProp('name', v)} /></Row><Row label="Place"><Text v={p.place} on={(v) => setProp('place', v)} /></Row>
      <Row label="Stars"><Seg value={p.stars || 5} onChange={(v) => setProp('stars', v || 5)} options={[1, 2, 3, 4, 5].map((n) => ({ v: n, label: String(n) }))} /></Row><Row label="Photo (optional)"><ImageField value={p.image || ''} onChange={(v) => setProp('image', v)} /></Row></>;
    case 'faq': return <Row label="Questions"><List label="Q" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ q: 'Question?', a: 'Answer.' }} render={(it, set) => <><Text v={it.q} on={(v) => set({ q: v })} ph="Question" /><Text v={it.a} on={(v) => set({ a: v })} long ph="Answer" /></>} /></Row>;
    case 'countdown': return <>
      <Row label="Counts down to"><SEL value={p.mode || 'visitor'} onChange={(v) => setProp('mode', v)} options={[['daily', 'The end of today (Bangladesh time), every day'], ['fixed', 'A fixed date and time (real offer end)'], ['visitor', 'Hours from each visitor\'s first visit']]} /></Row>
      {p.mode === 'fixed' && <Row label="Offer ends (Bangladesh time, YYYY-MM-DD HH:MM)"><Text v={p.endAt ?? ''} on={(v) => setProp('endAt', v)} ph="2026-12-31 23:59" /></Row>}
      {(p.mode ?? 'visitor') === 'visitor' && <Row label="Hours (restarts for each visitor)"><NumField value={p.hours} onChange={(v) => setProp('hours', v ?? 24)} min={1} max={720} placeholder="24" /></Row>}
      <Row label="Look"><SEL value={p.variant || 'boxes'} onChange={(v) => setProp('variant', v)} options={[['boxes', 'Three big boxes'], ['bar', 'Slim bar (label, time, note)'], ['inline', 'One line of text']]} /></Row>
      {(p.variant === 'bar' || p.variant === 'inline') && <Row label="Text before the time"><Text v={p.label ?? ''} on={(v) => setProp('label', v)} /></Row>}
      {p.variant === 'bar' && <Row label="Text after the time ({off} = discount %)"><Text v={p.suffix ?? ''} on={(v) => setProp('suffix', v)} /></Row>}
    </>;
    case 'spacer': return <Row label="Height (px)"><NumField value={p.h} onChange={(v) => setProp('h', v ?? 32)} min={4} max={400} placeholder="32" /></Row>;
    case 'divider': return <><Row label="Thickness"><NumField value={p.thickness} onChange={(v) => setProp('thickness', v ?? 2)} min={1} max={12} placeholder="2" /></Row><Row label="Colour"><ColorField value={p.color} onChange={(v) => setProp('color', v)} theme={theme} /></Row></>;
    case 'compare': return <><Row label="Before image"><ImageField value={p.before || ''} onChange={(v) => setProp('before', v)} /></Row><Row label="After image"><ImageField value={p.after || ''} onChange={(v) => setProp('after', v)} /></Row>
      <Row label="Before label"><Text v={p.labelBefore} on={(v) => setProp('labelBefore', v)} /></Row><Row label="After label"><Text v={p.labelAfter} on={(v) => setProp('labelAfter', v)} /></Row></>;
    case 'html': return <Row label="HTML (runs in a safe frame)"><Textarea value={p.code ?? ''} onChange={(e) => setProp('code', e.target.value)} rows={12} className="font-mono text-xs" /></Row>;
    case 'price': return <p className="text-xs text-muted-foreground">Shows the attached product's price and discount automatically. Style it in the Style tab.</p>;
    case 'matrix': return <>
      <Row label="Column titles (yours first)"><div className="space-y-1.5">{[0, 1, 2].map((i) => <Text key={i} v={(p.heads || [])[i] ?? ''} on={(v) => { const h = [...(p.heads || ['', '', ''])]; h[i] = v; setProp('heads', h); }} ph={`Column ${i + 1}`} />)}</div></Row>
      <Row label="Rows (type + for a tick, − for a cross, or any text)"><List label="Row" items={p.rows || []} onChange={(a) => setProp('rows', a)} blank={{ l: 'Feature', a: '+', b: '−', c: '−' }} render={(it, set) => <><Text v={it.l} on={(v) => set({ l: v })} ph="Feature" /><div className="grid grid-cols-3 gap-1"><Text v={it.a} on={(v) => set({ a: v })} ph="Yours" /><Text v={it.b} on={(v) => set({ b: v })} ph="2nd" /><Text v={it.c} on={(v) => set({ c: v })} ph="3rd" /></div></>} /></Row>
    </>;
    case 'pricetiles': return <>
      <p className="text-xs text-muted-foreground">Prices come from the attached product (English digits). Regular price shows only when the product has a higher compare price.</p>
      <Row label="Look"><SEL value={p.variant || 'strip'} onChange={(v) => setProp('variant', v)} options={[['panel', 'Price panel (regular | offer)'], ['card', 'Offer card (price, badges, button)'], ['offer', 'Offer banner with button'], ['strip', '3-tile strip'], ['banner', '3-tile banner']]} /></Row>
      {p.variant === 'offer' && <><Row label="Title"><Text v={p.title ?? ''} on={(v) => setProp('title', v)} /></Row><Row label="Text under the title"><Text v={p.sub ?? ''} on={(v) => setProp('sub', v)} /></Row><Row label="Button label"><Text v={p.btnText ?? 'এখনই অর্ডার করুন'} on={(v) => setProp('btnText', v)} /></Row>
        <Row label="Banner colour (blank = theme navy)"><ColorField value={p.bgA} onChange={(v) => setProp('bgA', v ? tokenHex(v, theme) : undefined)} theme={theme} /></Row></>}
      {p.variant === 'card' && <><Row label="Button label"><Text v={p.btnText ?? 'এখনই অর্ডার করুন'} on={(v) => setProp('btnText', v)} /></Row><Row label="Small note under the button"><Text v={p.note ?? ''} on={(v) => setProp('note', v)} /></Row></>}
      {p.variant === 'offer' && <><div className="flex items-center justify-between"><span className="text-xs">Light look (white card)</span><Switch checked={!!p.light} onCheckedChange={(v) => setProp('light', v)} /></div>
        <Row label="Countdown line under the text (blank = none)"><Text v={p.cdLabel ?? ''} on={(v) => setProp('cdLabel', v)} ph="অফার শেষ হতে বাকি" /></Row></>}
      <Row label="Regular price label"><Text v={p.regLabel ?? 'নিয়মিত মূল্য'} on={(v) => setProp('regLabel', v)} /></Row>
      <Row label="Offer price label"><Text v={p.offerLabel ?? 'অফার মূল্য:'} on={(v) => setProp('offerLabel', v)} /></Row>
      {(p.variant === 'strip' || p.variant === 'banner' || !p.variant) && <div className="flex items-center justify-between"><span className="text-xs">Show delivery tile</span><Switch checked={p.showDelivery !== false} onCheckedChange={(v) => setProp('showDelivery', v)} /></div>}
      {(p.variant === 'strip' || p.variant === 'banner' || !p.variant) && p.showDelivery !== false && <><Row label="Delivery label"><Text v={p.delLabel ?? 'ডেলিভারি'} on={(v) => setProp('delLabel', v)} /></Row><Row label="Delivery value"><Text v={p.delValue ?? 'FREE'} on={(v) => setProp('delValue', v)} /></Row></>}
      {p.variant !== 'offer' && p.variant !== 'panel' && p.variant === 'banner' && <><Row label="Banner title (white)"><Text v={p.title1 ?? 'বিশেষ'} on={(v) => setProp('title1', v)} /></Row><Row label="Banner title (accent)"><Text v={p.title2 ?? 'অফার'} on={(v) => setProp('title2', v)} /></Row>
        <Row label="Banner text"><Text v={p.sub ?? ''} on={(v) => setProp('sub', v)} long /></Row>
        <Row label="Banner colour (left)"><ColorField value={p.bgA} onChange={(v) => setProp('bgA', v ? tokenHex(v, theme) : undefined)} theme={theme} /></Row><Row label="Banner colour (right)"><ColorField value={p.bgB} onChange={(v) => setProp('bgB', v ? tokenHex(v, theme) : undefined)} theme={theme} /></Row></>}</>;
    case 'cards': return <>
      <Row label="Cards"><List label="Card" items={p.items || []} onChange={(a) => setProp('items', a)} blank={{ image: '', title: 'Title', text: 'Description' }}
        render={(it, set) => <><Row label="Photo"><ImageField value={it.image || ''} onChange={(v) => set({ image: v })} /></Row><Text v={it.title} on={(v) => set({ title: v })} ph="Title" /><Text v={it.sub} on={(v) => set({ sub: v })} ph="Second line (optional)" /><Text v={it.badge} on={(v) => set({ badge: v })} ph="Badge after the second line (optional)" /><Text v={it.text} on={(v) => set({ text: v })} long ph="Text" /></>} /></Row>
      <Row label="Card look"><SEL value={p.variant || 'photo'} onChange={(v) => setProp('variant', v)} options={[['photo', 'Photo + text card'], ['overlay', 'Big photo with label on it'], ['info', 'Text-only fact card']]} /></Row>
      {p.variant === 'overlay' && <div className="flex items-center justify-between"><span className="text-xs">Label under the photo (photo shown in full)</span><Switch checked={!!p.below} onCheckedChange={(v) => setProp('below', v)} /></div>}
      {p.variant === 'overlay' && !p.below && <Row label="Card height (desktop / phone px)"><div className="flex gap-2"><NumField value={p.minH} onChange={(v) => setProp('minH', v)} min={140} max={700} placeholder="300" /><NumField value={p.mobMinH} onChange={(v) => setProp('mobMinH', v)} min={120} max={600} placeholder="235" /></div></Row>}
      <Row label="Desktop layout"><Seg value={p.dir || 'row'} onChange={(v) => setProp('dir', v || 'row')} options={[{ v: 'row', label: 'Photo beside' }, { v: 'stack', label: 'Photo on top' }]} /></Row>
      <Row label="Tablet layout"><Seg value={p.tabDir || p.dir || 'row'} onChange={(v) => setProp('tabDir', v || 'row')} options={[{ v: 'row', label: 'Photo beside' }, { v: 'stack', label: 'Photo on top' }]} /></Row>
      <Row label="Phone layout"><Seg value={p.mobDir || p.dir || 'row'} onChange={(v) => setProp('mobDir', v || 'row')} options={[{ v: 'row', label: 'Photo beside' }, { v: 'stack', label: 'Photo on top' }]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Show description on phones</span><Switch checked={p.mobText !== false} onCheckedChange={(v) => setProp('mobText', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Arrow between the first two cards</span><Switch checked={!!p.connector} onCheckedChange={(v) => setProp('connector', v)} /></div>
      <Row label="Photo width when beside (%)"><NumField value={p.imgW} onChange={(v) => setProp('imgW', v)} min={20} max={70} placeholder="40" /></Row>
      <Row label="Title size (desktop / phone px)"><div className="flex gap-2"><NumField value={p.titleSize} onChange={(v) => setProp('titleSize', v)} min={12} max={48} placeholder="22" /><NumField value={p.mobTitleSize} onChange={(v) => setProp('mobTitleSize', v)} min={10} max={36} placeholder="18" /></div></Row>
      <p className="text-xs text-muted-foreground">Cards per row and photo shape: Style tab, per device.</p></>;
    case 'checkout': return <>
      <p className="text-xs text-muted-foreground">The real order form (same fields, delivery rules and coupon as the shop). Fields are fixed; text and colours are yours.</p>
      <Row label="Title above the form (optional)"><Text v={p.title} on={(v) => setProp('title', v)} /></Row>
      <Row label="Order button text"><Text v={p.submitLabel} on={(v) => setProp('submitLabel', v)} ph="অর্ডার কনফার্ম করুন" /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Show product name and price</span><Switch checked={p.showProduct !== false} onCheckedChange={(v) => setProp('showProduct', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Show colour choice</span><Switch checked={p.showColors !== false} onCheckedChange={(v) => setProp('showColors', v)} /></div>
      <div className="flex items-center justify-between"><span className="text-xs">Show quantity</span><Switch checked={p.showQty !== false} onCheckedChange={(v) => setProp('showQty', v)} /></div>
      <Row label="Field background"><ColorField value={p.fieldBg} onChange={(v) => setProp('fieldBg', v ? tokenHex(v, theme) : undefined)} theme={theme} /></Row>
      <Row label="Field border colour"><ColorField value={p.fieldBorder} onChange={(v) => setProp('fieldBorder', v ? tokenHex(v, theme) : undefined)} theme={theme} /></Row>
      <Row label="Field and button corner radius"><NumField value={p.fieldRadius} onChange={(v) => setProp('fieldRadius', v)} max={40} /></Row>
      <p className="text-xs text-muted-foreground">Button colour = “Accent” and “Text on accent” in the Style tab. Card colour = “Card background”.</p></>;
    default: return null;
  }
}

const TEXTY = new Set(['heading', 'text', 'button', 'badge', 'icon-box', 'icon-list', 'review', 'reviews', 'faq', 'price', 'pricetiles', 'cards', 'matrix', 'countdown', 'marquee', 'stockbar', 'table', 'counter', 'steps', 'tabs', 'vreviews']);

function BoxStyle({ s, theme, setStyle, layout }: { s: Style; theme: LandingTheme; setStyle: (p: Partial<Style>) => void; layout?: 'section' | 'column' | 'widget' }) {
  const [link, setLink] = useState(true);
  const pad = (k: 'padT' | 'padR' | 'padB' | 'padL', v?: number) => setStyle(link && (k === 'padT' || k === 'padB') ? { padT: v, padB: v } : link ? { padL: v, padR: v } : { [k]: v });
  return (
    <div className="space-y-3">
      <Row label="Background colour"><ColorField value={s.bg} onChange={(v) => setStyle({ bg: v })} theme={theme} /></Row>
      {layout !== 'widget' && <><Row label="Background image"><ImageField value={s.bgImage || ''} onChange={(v) => setStyle({ bgImage: v || undefined })} /></Row>
        {s.bgImage && <Row label={`Dark overlay ${s.overlay ?? 0}%`}><input type="range" min={0} max={90} value={s.overlay ?? 0} onChange={(e) => setStyle({ overlay: +e.target.value })} className="w-full" /></Row>}
        {s.bgImage && <div className="flex items-center justify-between"><span className="text-xs">Parallax (image stays still while scrolling, desktop)</span><Switch checked={!!s.parallax} onCheckedChange={(v) => setStyle({ parallax: v || undefined })} /></div>}</>}
      <div className="grid grid-cols-2 gap-2">
        <Row label="Padding top"><NumField value={s.padT} onChange={(v) => pad('padT', v)} max={300} /></Row><Row label="Padding bottom"><NumField value={s.padB} onChange={(v) => pad('padB', v)} max={300} /></Row>
        <Row label="Padding left"><NumField value={s.padL} onChange={(v) => pad('padL', v)} max={300} /></Row><Row label="Padding right"><NumField value={s.padR} onChange={(v) => pad('padR', v)} max={300} /></Row>
      </div>
      <div className="flex items-center justify-between"><span className="text-xs">Keep top/bottom and left/right equal</span><Switch checked={link} onCheckedChange={setLink} /></div>
      {layout === 'column' && <Row label="Space between items (px)"><NumField value={s.gap} onChange={(v) => setStyle({ gap: v })} max={120} placeholder="14" /></Row>}
      {layout === 'widget' && <div className="grid grid-cols-2 gap-2"><Row label="Space above"><NumField value={s.marT} onChange={(v) => setStyle({ marT: v })} min={-60} max={300} /></Row><Row label="Space below"><NumField value={s.marB} onChange={(v) => setStyle({ marB: v })} min={-60} max={300} /></Row></div>}
      <div className="grid grid-cols-2 gap-2">
        <Row label="Corner radius"><NumField value={s.radius} onChange={(v) => setStyle({ radius: v })} max={80} /></Row>
        <Row label="Border width"><NumField value={s.borderW} onChange={(v) => setStyle({ borderW: v })} max={20} /></Row>
      </div>
      {!!s.borderW && <Row label="Border colour"><ColorField value={s.borderColor} onChange={(v) => setStyle({ borderColor: v })} theme={theme} /></Row>}
      <Row label="Shadow"><Seg value={s.shadow} onChange={(v) => setStyle({ shadow: v as any })} options={[{ v: 0, label: 'None' }, { v: 1, label: 'S' }, { v: 2, label: 'M' }, { v: 3, label: 'L' }]} /></Row>
      <div className="grid grid-cols-2 gap-2"><Row label="Max width (px)"><NumField value={s.maxW} onChange={(v) => setStyle({ maxW: v })} max={1600} /></Row><Row label="Min height (px)"><NumField value={s.minH} onChange={(v) => setStyle({ minH: v })} max={1200} /></Row></div>
    </div>
  );
}

function TextStyle({ s, theme, setStyle, widget }: { s: Style; theme: LandingTheme; setStyle: (p: Partial<Style>) => void; widget?: boolean }) {
  return (
    <div className="space-y-3">
      <Row label="Text colour"><ColorField value={s.color} onChange={(v) => setStyle({ color: v })} theme={theme} /></Row>
      {widget && <Row label="Font size (px)"><NumField value={s.size} onChange={(v) => setStyle({ size: v })} min={10} max={160} placeholder="auto" /></Row>}
      {widget && <Row label="Weight"><Seg value={s.weight} onChange={(v) => setStyle({ weight: v as number })} options={[{ v: 400, label: 'Regular' }, { v: 600, label: 'Semi' }, { v: 800, label: 'Bold' }]} /></Row>}
      <Row label="Align"><Seg value={s.align} onChange={(v) => setStyle({ align: v as any })} options={[{ v: 'left', label: <AlignLeft className="mx-auto h-3.5 w-3.5" />, title: 'Left' }, { v: 'center', label: <AlignCenter className="mx-auto h-3.5 w-3.5" />, title: 'Centre' }, { v: 'right', label: <AlignRight className="mx-auto h-3.5 w-3.5" />, title: 'Right' }]} /></Row>
      <div className="grid grid-cols-2 gap-2"><Row label="Line height"><NumField value={s.lineHeight} onChange={(v) => setStyle({ lineHeight: v })} min={1} max={3} step={0.1} /></Row><Row label="Letter spacing"><NumField value={s.letterSpacing} onChange={(v) => setStyle({ letterSpacing: v })} min={-2} max={12} step={0.5} /></Row></div>
      <Row label="Font"><SEL value={s.font || 'inherit'} onChange={(v) => setStyle({ font: v === 'inherit' ? undefined : (v as any) })} options={[['inherit', 'Page font'], ...FONT_OPTIONS]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Italic</span><Switch checked={!!s.italic} onCheckedChange={(v) => setStyle({ italic: v || undefined })} /></div>
    </div>
  );
}

const Visibility = ({ s, setStyle, device }: { s: Style; setStyle: (p: Partial<Style>) => void; device: Device }) => (
  <div className="flex items-center justify-between border-t pt-3"><span className="text-xs">Hide on {device}</span><Switch checked={!!s.hide} onCheckedChange={(v) => setStyle({ hide: v || undefined })} /></div>
);

/** Colours that restyle everything inside a widget / column / section. */
const ColourOverrides = ({ s, theme, setStyle, kind }: { s: Style; theme: LandingTheme; setStyle: (p: Partial<Style>) => void; kind: string }) => (
  <div className="space-y-3 rounded-lg border p-2">
    <p className="text-xs font-semibold">Colours inside this {kind}</p>
    <Row label="Accent (buttons, price, icons)"><ColorField value={s.accent} onChange={(v) => setStyle({ accent: v })} theme={theme} /></Row>
    <Row label="Text on accent"><ColorField value={s.accentText} onChange={(v) => setStyle({ accentText: v })} theme={theme} /></Row>
    <Row label="Card background"><ColorField value={s.surface} onChange={(v) => setStyle({ surface: v })} theme={theme} /></Row>
  </div>
);

const RATIOS: [string, string][] = [['', 'Original / default'], ['1/1', 'Square'], ['4/3', 'Landscape 4:3'], ['3/2', 'Landscape 3:2'], ['16/9', 'Wide 16:9'], ['21/9', 'Panorama'], ['3/4', 'Portrait 3:4'], ['4/5', 'Portrait 4:5'], ['9/16', 'Vertical 9:16']];

export function Gradient({ s, theme, setStyle, text }: { s: Style; theme: LandingTheme; setStyle: (p: Partial<Style>) => void; text?: boolean }) {
  const on = !!(s.gradA && s.gradB);
  return (
    <div className="space-y-2 rounded-lg border p-2">
      <div className="flex items-center justify-between"><span className="text-xs font-semibold">Gradient</span>
        <Switch checked={on} onCheckedChange={(v) => setStyle(v ? { gradA: 'accent', gradB: 'deep', gradAngle: 135, gradType: 'linear' } : { gradA: undefined, gradB: undefined, gradC: undefined, textGrad: undefined })} /></div>
      {on && <>
        <div className="h-8 rounded-md border" style={{ background: s.gradType === 'radial' ? `radial-gradient(circle,${tokenColor(s.gradA, theme)},${tokenColor(s.gradB, theme)})` : `linear-gradient(${s.gradAngle ?? 135}deg,${tokenColor(s.gradA, theme)},${s.gradC ? tokenColor(s.gradC, theme) + ',' : ''}${tokenColor(s.gradB, theme)})` }} />
        <Row label="Colour 1"><ColorField value={s.gradA} onChange={(v) => setStyle({ gradA: v })} theme={theme} /></Row>
        <Row label="Colour 2"><ColorField value={s.gradB} onChange={(v) => setStyle({ gradB: v })} theme={theme} /></Row>
        <Row label="Middle colour (optional)"><ColorField value={s.gradC} onChange={(v) => setStyle({ gradC: v })} theme={theme} /></Row>
        <Row label="Type"><Seg value={s.gradType || 'linear'} onChange={(v) => setStyle({ gradType: v || 'linear' })} options={[{ v: 'linear', label: 'Linear' }, { v: 'radial', label: 'Radial' }]} /></Row>
        {(s.gradType || 'linear') === 'linear' && <Row label={`Angle ${s.gradAngle ?? 135}°`}><input type="range" min={0} max={360} value={s.gradAngle ?? 135} onChange={(e) => setStyle({ gradAngle: +e.target.value })} className="w-full" /></Row>}
        {text && <div className="flex items-center justify-between"><span className="text-xs">Use as text colour</span><Switch checked={!!s.textGrad} onCheckedChange={(v) => setStyle({ textGrad: v || undefined })} /></div>}
      </>}
    </div>
  );
}

function Effects({ s, setStyle, id }: { s: Style; setStyle: (p: Partial<Style>) => void; id: string }) {
  return (
    <div className="space-y-2 rounded-lg border p-2">
      <p className="text-xs font-semibold">Motion effects</p>
      <Row label="Entrance animation (when it scrolls into view)"><SEL value={s.anim || 'none'} onChange={(v) => setStyle({ anim: v === 'none' ? undefined : (v as Style['anim']) })} options={[['none', 'None'], ['fade', 'Fade in'], ['up', 'Slide up'], ['down', 'Slide down'], ['left', 'Slide from left'], ['right', 'Slide from right'], ['zoom', 'Zoom in'], ['flip', 'Flip in'], ['bounce', 'Bounce in'], ['blur', 'Blur in'], ['rise', 'Rise and grow'], ['rotate', 'Rotate in']]} /></Row>
      {s.anim && <><div className="grid grid-cols-2 gap-2"><Row label="Duration (s)"><NumField value={s.animDur} onChange={(v) => setStyle({ animDur: v })} min={0.2} max={5} step={0.1} placeholder="0.7" /></Row><Row label="Delay (s)"><NumField value={s.animDelay} onChange={(v) => setStyle({ animDelay: v })} min={0} max={5} step={0.1} placeholder="0" /></Row></div>
        <Button type="button" size="sm" variant="outline" className="h-8 w-full text-xs" onClick={() => setTimeout(() => replayAnim(id), 50)}>▶ Play animation</Button></>}
      <Row label="Endless effect"><SEL value={s.loop || 'none'} onChange={(v) => setStyle({ loop: v === 'none' ? undefined : (v as Style['loop']) })} options={[['none', 'None'], ['pulse', 'Pulse (good for buttons)'], ['float', 'Float'], ['shake', 'Attention shake'], ['glow', 'Glow'], ['swing', 'Swing'], ['spin', 'Spin'], ['cta', 'Button attention (pulse, ring and shine)'], ['heartbeat', 'Heartbeat'], ['wobble', 'Wobble']]} /></Row>
      <div className="flex items-center justify-between"><span className="text-xs">Items come in one by one (lists, cards, gallery, steps)</span><Switch checked={!!s.stagger} onCheckedChange={(v) => setStyle({ stagger: v || undefined })} /></div>
      <Row label="Hover effect (desktop)"><SEL value={s.hover || 'none'} onChange={(v) => setStyle({ hover: v === 'none' ? undefined : (v as Style['hover']) })} options={[['none', 'None'], ['lift', 'Lift up'], ['scale', 'Grow'], ['glow', 'Glow outline'], ['tilt', 'Tilt'], ['shine', 'Shine sweep']]} /></Row>
    </div>
  );
}

const LAYOUTS: { label: string; spans: number[] }[] = [
  { label: '1', spans: [12] }, { label: '1/2 · 1/2', spans: [6, 6] }, { label: '2/3 · 1/3', spans: [8, 4] }, { label: '1/3 · 2/3', spans: [4, 8] },
  { label: '7 · 5', spans: [7, 5] }, { label: '5 · 7', spans: [5, 7] }, { label: '3 columns', spans: [4, 4, 4] }, { label: '4 columns', spans: [3, 3, 3, 3] },
];

const STYLE_CLIP = 'zb:lp-style-clip';

export default function Inspector({ node, style: st, device, hasOverride, onReset, theme, setProp, setStyle, setNode, setSpans }: InspectorProps) {
  const title = node.kind === 'widget' ? WIDGET_LABELS[node.n.type] : node.kind === 'column' ? 'Column' : (node.n.name || 'Section');
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold"><span className="min-w-0 flex-1 truncate">{title}<span className="ml-2 text-xs font-normal text-muted-foreground capitalize">{node.kind}</span></span>
        <button type="button" className="text-[11px] font-normal text-primary underline" title="Copy this item's style (all devices)" onClick={() => { try { localStorage.setItem(STYLE_CLIP, JSON.stringify(node.n.style || {})); toast.success('Style copied'); } catch { /* storage blocked */ } }}>Copy style</button>
        <button type="button" className="text-[11px] font-normal text-primary underline" title="Paste the copied style here" onClick={() => { try { const v = localStorage.getItem(STYLE_CLIP); if (!v) { toast.error('Copy a style first'); return; } setNode({ style: JSON.parse(v) }); toast.success('Style pasted'); } catch { toast.error('Could not paste'); } }}>Paste</button></div>
      {device !== 'desktop' && (
        <div className="flex items-center justify-between gap-2 border-b bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
          <span>Style changes here apply to <b>{device}</b> only.</span>
          {hasOverride && <button type="button" className="underline" onClick={onReset}>Reset to desktop</button>}
        </div>)}
      <Tabs defaultValue={node.kind === 'widget' ? 'content' : 'style'} key={node.n.id} className="min-h-0 flex-1 overflow-y-auto">
        <TabsList className="m-3 grid grid-cols-2"><TabsTrigger value="content">{node.kind === 'widget' ? 'Content' : 'Layout'}</TabsTrigger><TabsTrigger value="style">Style</TabsTrigger></TabsList>
        <TabsContent value="content" className="space-y-3 px-3 pb-6">
          {node.kind === 'widget' && <WidgetContent w={node.n} theme={theme} setProp={setProp} />}
          {node.kind === 'column' && <>
            <Row label={`Width on ${device} (of 12)`}><NumField value={device === 'desktop' ? node.n.span : st.span ?? (device === 'mobile' ? 12 : node.n.span)} min={1} max={12}
              onChange={(v) => (device === 'desktop' ? setNode({ span: v ?? 12 }) : setStyle({ span: v }))} /></Row>
            <Row label="Vertical position"><Seg value={node.n.valign} onChange={(v) => setNode({ valign: v })} options={[{ v: 'start', label: 'Top' }, { v: 'center', label: 'Middle' }, { v: 'end', label: 'Bottom' }]} /></Row></>}
          {node.kind === 'section' && <>
            <Row label="Name (for your reference)"><Text v={node.n.name} on={(v) => setNode({ name: v })} /></Row>
            <Row label="Columns"><div className="grid grid-cols-2 gap-1.5">{LAYOUTS.map((l) => (
              <Button key={l.label} type="button" size="sm" variant={JSON.stringify(node.n.columns.map((c) => c.span)) === JSON.stringify(l.spans) ? 'default' : 'outline'} className="h-8 text-xs" onClick={() => setSpans(l.spans)}>{l.label}</Button>))}</div></Row>
            <div className="grid grid-cols-2 gap-2"><Row label="Content width (px)"><NumField value={node.n.maxW || undefined} onChange={(v) => setNode({ maxW: v ?? 0 })} min={320} max={1600} placeholder="full" /></Row><Row label="Gap between columns"><NumField value={node.n.gap} onChange={(v) => setNode({ gap: v ?? 0 })} max={120} /></Row></div>
            <div className="flex items-center justify-between"><span className="text-xs">Reverse column order on mobile</span><Switch checked={!!node.n.reverseM} onCheckedChange={(v) => setNode({ reverseM: v })} /></div></>}
        </TabsContent>
        <TabsContent value="style" className="space-y-3 px-3 pb-6">
          {(node.kind === 'section' || (node.kind === 'widget' && TEXTY.has(node.n.type))) && <TextStyle s={st} theme={theme} setStyle={setStyle} widget={node.kind === 'widget'} />}
          {node.kind === 'widget' && ['image', 'video', 'gallery', 'slider', 'reviews', 'cards', 'compare'].includes(node.n.type) && <Row label={`Image shape on ${device}`}><SEL value={st.ratio || ''} onChange={(v) => setStyle({ ratio: v || undefined })} options={RATIOS} /></Row>}
          {node.kind === 'widget' && ['gallery', 'slider', 'reviews', 'cards', 'vreviews'].includes(node.n.type) && <Row label={`Items per row on ${device}`}><Seg value={st.cols ?? (device === 'mobile' ? 1 : 3)} onChange={(v) => setStyle({ cols: v as number })} options={[1, 2, 3, 4, 5].map((n) => ({ v: n, label: String(n) }))} /></Row>}
          {node.kind === 'widget' && node.n.type === 'icon-box' && <Row label={`Icon position on ${device}`}><Seg value={st.layout ?? node.n.props.layout} onChange={(v) => setStyle({ layout: v as any })} options={[{ v: 'stack', label: 'On top' }, { v: 'row', label: 'Beside' }]} /></Row>}
          <ColourOverrides s={st} theme={theme} setStyle={setStyle} kind={node.kind} />
          <div className="border-t pt-3"><BoxStyle s={st} theme={theme} setStyle={setStyle} layout={node.kind} /></div>
          <Gradient s={st} theme={theme} setStyle={setStyle} text={node.kind === 'widget' && ['heading', 'text', 'price'].includes(node.n.type)} />
          <Row label={`Opacity ${st.opacity ?? 100}%`}><input type="range" min={0} max={100} value={st.opacity ?? 100} onChange={(e) => setStyle({ opacity: +e.target.value === 100 ? undefined : +e.target.value })} className="w-full" /></Row>
          <Effects s={st} setStyle={setStyle} id={node.n.id} />
          <Visibility s={st} setStyle={setStyle} device={device} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
