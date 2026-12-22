import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, List, ListOrdered, Quote, Minus,
  AlignLeft, AlignCenter, AlignRight, Link as LinkIcon, Image as ImageIcon, Video, Table as TableIcon,
  Undo2, Redo2, Eye, Pencil, Code2, Smartphone, Monitor, Palette, Highlighter, Save, Loader2, MoveVertical, Unlink,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { prepareImageUpload } from '@/lib/prepareImageUpload';
import { PUBLIC_IMAGE_CACHE_CONTROL } from '@/lib/publicImageCache';
import { hasDescriptionContent, productDescription, sanitizeDescriptionHtml } from '@/lib/richDescription';
import { parseVideoUrl } from '@/lib/descriptionEmbeds';
import { announceStorefrontChange } from '@/lib/storefrontRevision';
import {
  DESCRIPTION_AUTOSAVE_MS, clearDescriptionDraft, readDescriptionDraft, writeDescriptionDraft,
} from '@/lib/descriptionDraft';
import { descriptionExtensions, type ImageAlign, type ImageWidth, type SpacerSize } from './extensions';

export const DESCRIPTION_IMAGE_BUCKET = 'product-description-images';
const IMAGE_MAX_WIDTH = 1200;
const IMAGE_TARGET_BYTES = 200 * 1024;

const BRAND_COLORS = ['#EC6A13', '#F59F0A', '#181E39', '#111827', '#4B5563', '#DC2626', '#16A34A', '#2563EB', '#7C3AED'];
const HIGHLIGHT_COLORS = ['#FEF08A', '#FED7AA', '#FECACA', '#BBF7D0', '#BFDBFE', '#E9D5FF'];
const FONT_SIZES: Array<{ label: string; value: string | null }> = [
  { label: 'Small', value: '0.875em' },
  { label: 'Normal', value: null },
  { label: 'Large', value: '1.25em' },
  { label: 'X-Large', value: '1.5em' },
];

interface Props {
  /** Saved products.description_html. */
  value: string | null | undefined;
  /** Legacy products.description_en, used as the starting point when value is empty. */
  legacyHtml?: string | null;
  /** Product id; null for a product not saved yet (draft key "new", Save via the form). */
  productId?: string | null;
  /** Sanitized HTML on every change, so the product form saves it too. */
  onChange: (html: string) => void;
  /** Called after the editor's own Save button wrote description_html. */
  onSaved?: (html: string) => void;
}

function ToolButton({ active, disabled, onClick, title, children }: {
  active?: boolean; disabled?: boolean; onClick: () => void; title: string; children: ReactNode;
}) {
  return (
    <Button
      type="button" variant="ghost" size="sm" title={title} aria-label={title} aria-pressed={active}
      disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn('h-8 w-8 p-0', active && 'bg-muted text-primary')}
    >
      {children}
    </Button>
  );
}

const Divider = () => <span className="mx-1 h-6 w-px bg-border" aria-hidden />;

function Swatches({ colors, onPick, onClear, clearLabel }: {
  colors: string[]; onPick: (c: string) => void; onClear: () => void; clearLabel: string;
}) {
  const [custom, setCustom] = useState('#EC6A13');
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-6 gap-1.5">
        {colors.map((c) => (
          <button key={c} type="button" title={c} onClick={() => onPick(c)}
            className="h-6 w-6 rounded border border-border" style={{ backgroundColor: c }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)}
          className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" aria-label="Custom color" />
        <Button type="button" size="sm" variant="outline" onClick={() => onPick(custom)}>Apply</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClear}>{clearLabel}</Button>
      </div>
    </div>
  );
}

function LinkControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [newTab, setNewTab] = useState(true);
  const onOpen = (next: boolean) => {
    if (next) {
      const attrs = editor.getAttributes('link');
      setUrl(attrs.href || '');
      setNewTab(attrs.href ? attrs.target === '_blank' : true);
    }
    setOpen(next);
  };
  const apply = () => {
    const href = url.trim();
    if (!href) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setOpen(false); return; }
    const safe = /^(https?:|mailto:|tel:|\/|#)/i.test(href) ? href : `https://${href}`;
    editor.chain().focus().extendMarkRange('link')
      .setLink({ href: safe, target: newTab ? '_blank' : null, rel: newTab ? 'noopener noreferrer nofollow' : null })
      .run();
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={onOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" title="Link" aria-label="Link"
          className={cn('h-8 w-8 p-0', editor.isActive('link') && 'bg-muted text-primary')}>
          <LinkIcon className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3" align="start">
        <Input placeholder="https://..." value={url} onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }} autoFocus />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={newTab} onCheckedChange={(v) => setNewTab(v === true)} /> Open in new tab
        </label>
        <div className="flex justify-between">
          <Button type="button" size="sm" variant="ghost"
            onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setOpen(false); }}>
            <Unlink className="mr-1 h-4 w-4" /> Remove
          </Button>
          <Button type="button" size="sm" onClick={apply}>Apply</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function VideoControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const insert = () => {
    const embed = parseVideoUrl(url);
    if (!embed) { setError('Only YouTube or Facebook video links are supported.'); return; }
    editor.chain().focus().setVideoEmbed(embed).run();
    setUrl(''); setError(''); setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" title="Video (YouTube / Facebook)" aria-label="Video"
          className="h-8 w-8 p-0"><Video className="h-4 w-4" /></Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2" align="start">
        <Input placeholder="YouTube or Facebook video URL" value={url}
          onChange={(e) => { setUrl(e.target.value); setError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); insert(); } }} autoFocus />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end"><Button type="button" size="sm" onClick={insert}>Insert</Button></div>
      </PopoverContent>
    </Popover>
  );
}

function ImageControls({ editor }: { editor: Editor }) {
  const attrs = editor.getAttributes('image');
  const [alt, setAlt] = useState<string>(attrs.alt || '');
  useEffect(() => { setAlt(attrs.alt || ''); }, [attrs.src, attrs.alt]);
  const set = (next: Record<string, string>) => editor.chain().focus().updateAttributes('image', next).run();
  const aligns: Array<[ImageAlign, string]> = [['left', 'Left'], ['center', 'Center'], ['full', 'Full width']];
  const widths: ImageWidth[] = ['50', '75', '100'];
  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-2 py-1.5 text-xs">
      <span className="font-medium">Image:</span>
      {aligns.map(([value, label]) => (
        <Button key={value} type="button" size="sm" variant={attrs.align === value ? 'default' : 'outline'}
          className="h-7 px-2 text-xs" onClick={() => set(value === 'full' ? { align: value, width: '100' } : { align: value })}>{label}</Button>
      ))}
      <Divider />
      {widths.map((w) => (
        <Button key={w} type="button" size="sm" variant={attrs.width === w ? 'default' : 'outline'}
          className="h-7 px-2 text-xs" onClick={() => set({ width: w })}>{w}%</Button>
      ))}
      <Divider />
      <Input value={alt} placeholder="Alt text (ছবির বর্ণনা)" className="h-7 w-56 text-xs"
        onChange={(e) => setAlt(e.target.value)} onBlur={() => set({ alt: alt.trim() })}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); set({ alt: alt.trim() }); } }} />
    </div>
  );
}

function TableControls({ editor }: { editor: Editor }) {
  const chain = () => editor.chain().focus();
  const items: Array<[string, () => void]> = [
    ['+ Row above', () => chain().addRowBefore().run()],
    ['+ Row below', () => chain().addRowAfter().run()],
    ['− Row', () => chain().deleteRow().run()],
    ['+ Col left', () => chain().addColumnBefore().run()],
    ['+ Col right', () => chain().addColumnAfter().run()],
    ['− Col', () => chain().deleteColumn().run()],
    ['Header row', () => chain().toggleHeaderRow().run()],
    ['Delete table', () => chain().deleteTable().run()],
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t bg-muted/40 px-2 py-1.5 text-xs">
      <span className="font-medium">Table:</span>
      {items.map(([label, run]) => (
        <Button key={label} type="button" size="sm" variant="outline" className="h-7 px-2 text-xs"
          onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</Button>
      ))}
    </div>
  );
}

/**
 * Preview in an iframe with the app's own stylesheets, so viewport media
 * queries behave exactly as on a 375 px phone or a desktop product page.
 */
function PreviewFrame({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(200);
  const srcDoc = useMemo(() => {
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">${styles}</head>`
      + `<body style="margin:0;background:transparent"><div class="rd-prose max-w-none rich-description">${html}</div></body></html>`;
  }, [html]);
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | null = null;
    const measure = () => {
      const body = frame.contentDocument?.body;
      if (body) setHeight(Math.max(120, body.scrollHeight + 8));
    };
    const onLoad = () => {
      measure();
      const body = frame.contentDocument?.body;
      if (body && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        observer.observe(body);
      }
    };
    frame.addEventListener('load', onLoad);
    return () => { frame.removeEventListener('load', onLoad); observer?.disconnect(); };
  }, [srcDoc]);
  return (
    <iframe ref={ref} title="Description preview" srcDoc={srcDoc} sandbox="allow-same-origin allow-popups allow-scripts"
      className="block w-full border-0" style={{ height }} />
  );
}

const ProductDescriptionEditor = ({ value, legacyHtml, productId, onChange, onSaved }: Props) => {
  const { toast } = useToast();
  const draftId = productId || 'new';
  const initial = useMemo(
    () => sanitizeDescriptionHtml(hasDescriptionContent(value) ? value : legacyHtml || ''),
    // Only the first render decides the starting content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [mode, setMode] = useState<'edit' | 'html' | 'mobile' | 'desktop'>('edit');
  // Raw HTML typed/pasted in HTML mode (saved as-is after sanitizing).
  const [code, setCode] = useState('');
  const codePending = useRef(false);
  const [html, setHtml] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedHtml, setSavedHtml] = useState(sanitizeDescriptionHtml(value || ''));
  const [draft, setDraft] = useState(() => {
    const found = readDescriptionDraft(draftId);
    return found && found.html !== initial ? found : null;
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const lastAutosaved = useRef(initial);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: descriptionExtensions('প্রোডাক্টের বিবরণ লিখুন…'),
    content: initial,
    editorProps: {
      attributes: { class: 'rd-prose max-w-none rich-description min-h-[320px] px-4 py-3 focus:outline-none' },
    },
    onUpdate: ({ editor: e }) => {
      const next = e.isEmpty ? '' : sanitizeDescriptionHtml(e.getHTML());
      setHtml(next);
      onChangeRef.current(next);
    },
  });

  // Legacy text is only a starting point: nothing is written to description_html
  // until the admin actually edits (onUpdate) or presses Save.

  // Autosave the working copy every 10 s while it differs from the last autosave.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (html === lastAutosaved.current) return;
      lastAutosaved.current = html;
      if (html === savedHtml) clearDescriptionDraft(draftId);
      else writeDescriptionDraft(draftId, html);
    }, DESCRIPTION_AUTOSAVE_MS);
    return () => window.clearInterval(timer);
  }, [html, savedHtml, draftId]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => e ? {
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'),
      strike: e.isActive('strike'), bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'), image: e.isActive('image'), table: e.isActive('table'),
      block: e.isActive('heading', { level: 2 }) ? 'h2' : e.isActive('heading', { level: 3 }) ? 'h3'
        : e.isActive('heading', { level: 4 }) ? 'h4' : 'p',
      align: e.isActive({ textAlign: 'center' }) ? 'center' : e.isActive({ textAlign: 'right' }) ? 'right' : 'left',
      fontSize: (e.getAttributes('textStyle').fontSize as string | undefined) || null,
      canUndo: e.can().undo(), canRedo: e.can().redo(),
    } : null,
  });

  const uploadImage = useCallback(async (file: File) => {
    if (!editor) return;
    setUploading(true);
    try {
      const prepared = await prepareImageUpload(file, {
        maxWidth: IMAGE_MAX_WIDTH, quality: 0.8, targetBytes: IMAGE_TARGET_BYTES,
      });
      const path = `${productId || 'new'}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;
      const { error } = await supabase.storage.from(DESCRIPTION_IMAGE_BUCKET).upload(path, prepared, {
        contentType: 'image/webp', cacheControl: PUBLIC_IMAGE_CACHE_CONTROL, upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from(DESCRIPTION_IMAGE_BUCKET).getPublicUrl(path);
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      editor.chain().focus().setImage({ src: data.publicUrl, alt }).run();
      toast({ title: 'Image added', description: `${Math.round(prepared.size / 1024)} KB WebP` });
    } catch (error) {
      toast({ title: 'Image upload failed', description: error instanceof Error ? error.message : String(error), variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }, [editor, productId, toast]);

  const save = async () => {
    if (!productId) return;
    setSaving(true);
    try {
      const clean = sanitizeDescriptionHtml(html);
      const stored = hasDescriptionContent(clean) ? clean : null;
      const { error } = await supabase.from('products').update({ description_html: stored }).eq('id', productId);
      if (error) throw error;
      setSavedHtml(clean);
      lastAutosaved.current = clean;
      clearDescriptionDraft(draftId);
      setDraft(null);
      onSaved?.(clean);
      announceStorefrontChange();
      toast({ title: 'Description saved' });
    } catch (error) {
      toast({ title: 'Save failed', description: error instanceof Error ? error.message : String(error), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const restoreDraft = () => {
    if (!editor || !draft) return;
    editor.commands.setContent(sanitizeDescriptionHtml(draft.html), { emitUpdate: true });
    setDraft(null);
  };
  const discardDraft = () => { clearDescriptionDraft(draftId); setDraft(null); };

  if (!editor || !state) {
    return <div className="flex h-40 items-center justify-center rounded-md border"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  }

  const chain = () => editor.chain().focus();
  const setBlock = (block: string) => {
    if (block === 'p') chain().setParagraph().run();
    else chain().toggleHeading({ level: Number(block.slice(1)) as 2 | 3 | 4 }).run();
  };
  const dirty = html !== savedHtml;
  const switchMode = (next: typeof mode) => {
    if (next === 'html' && mode !== 'html') setCode(html);
    if (next === 'edit' && codePending.current) {
      // Hand the pasted HTML to the visual editor (it keeps the supported formatting).
      editor.commands.setContent(sanitizeDescriptionHtml(code), { emitUpdate: false });
      codePending.current = false;
    }
    setMode(next);
  };
  const onCodeChange = (value: string) => {
    setCode(value);
    codePending.current = true;
    const clean = sanitizeDescriptionHtml(value);
    setHtml(clean);
    onChangeRef.current(clean);
  };
  const view = productDescription(html, null);
  const previewHtml = view.kind === 'html' ? view.html
    : view.kind === 'text' ? `<div style="white-space:pre-line">${view.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>` : '';

  return (
    <div className="rounded-md border bg-background">
      {draft && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>আগের একটা অসংরক্ষিত ড্রাফট পাওয়া গেছে ({new Date(draft.savedAt).toLocaleString()})।</span>
          <span className="flex gap-2">
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={restoreDraft}>Restore</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={discardDraft}>Discard</Button>
          </span>
        </div>
      )}

      <div className="sticky top-[var(--product-form-bar,0px)] z-20 rounded-t-md border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
          {mode === 'edit' && (<>
            <select value={state.block} onChange={(e) => setBlock(e.target.value)} title="Text style"
              className="h-8 rounded-md border border-input bg-background px-2 text-sm">
              <option value="p">Paragraph</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="h4">Heading 4</option>
            </select>
            <select value={state.fontSize ?? ''} title="Font size"
              onChange={(e) => (e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run())}
              className="ml-1 h-8 rounded-md border border-input bg-background px-2 text-sm">
              {FONT_SIZES.map((f) => <option key={f.label} value={f.value ?? ''}>{f.label}</option>)}
            </select>
            <Divider />
            <ToolButton title="Bold" active={state.bold} onClick={() => chain().toggleBold().run()}><Bold className="h-4 w-4" /></ToolButton>
            <ToolButton title="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()}><Italic className="h-4 w-4" /></ToolButton>
            <ToolButton title="Underline" active={state.underline} onClick={() => chain().toggleUnderline().run()}><UnderlineIcon className="h-4 w-4" /></ToolButton>
            <ToolButton title="Strikethrough" active={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough className="h-4 w-4" /></ToolButton>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" title="Text color" aria-label="Text color" className="h-8 w-8 p-0"><Palette className="h-4 w-4" /></Button>
              </PopoverTrigger>
              <PopoverContent className="w-64" align="start">
                <Swatches colors={BRAND_COLORS} clearLabel="Default"
                  onPick={(c) => chain().setColor(c).run()} onClear={() => chain().unsetColor().run()} />
              </PopoverContent>
            </Popover>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" title="Highlight" aria-label="Highlight" className="h-8 w-8 p-0"><Highlighter className="h-4 w-4" /></Button>
              </PopoverTrigger>
              <PopoverContent className="w-64" align="start">
                <Swatches colors={HIGHLIGHT_COLORS} clearLabel="None"
                  onPick={(c) => chain().setHighlight({ color: c }).run()} onClear={() => chain().unsetHighlight().run()} />
              </PopoverContent>
            </Popover>
            <Divider />
            <ToolButton title="Align left" active={state.align === 'left'} onClick={() => chain().setTextAlign('left').run()}><AlignLeft className="h-4 w-4" /></ToolButton>
            <ToolButton title="Align center" active={state.align === 'center'} onClick={() => chain().setTextAlign('center').run()}><AlignCenter className="h-4 w-4" /></ToolButton>
            <ToolButton title="Align right" active={state.align === 'right'} onClick={() => chain().setTextAlign('right').run()}><AlignRight className="h-4 w-4" /></ToolButton>
            <Divider />
            <ToolButton title="Bullet list" active={state.bullet} onClick={() => chain().toggleBulletList().run()}><List className="h-4 w-4" /></ToolButton>
            <ToolButton title="Numbered list" active={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></ToolButton>
            <ToolButton title="Quote" active={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote className="h-4 w-4" /></ToolButton>
            <ToolButton title="Divider" onClick={() => chain().setHorizontalRule().run()}><Minus className="h-4 w-4" /></ToolButton>
            <Divider />
            <LinkControl editor={editor} />
            <ToolButton title={uploading ? 'Uploading…' : 'Image'} disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
            </ToolButton>
            <VideoControl editor={editor} />
            <ToolButton title="Table" active={state.table}
              onClick={() => chain().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}><TableIcon className="h-4 w-4" /></ToolButton>
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" title="Spacer" aria-label="Spacer" className="h-8 w-8 p-0"><MoveVertical className="h-4 w-4" /></Button>
              </PopoverTrigger>
              <PopoverContent className="w-44 space-y-1 p-2" align="start">
                {([['sm', 'Small space'], ['md', 'Medium space'], ['lg', 'Large space']] as Array<[SpacerSize, string]>).map(([size, label]) => (
                  <Button key={size} type="button" variant="ghost" size="sm" className="w-full justify-start"
                    onClick={() => chain().setSpacer(size).run()}>{label}</Button>
                ))}
              </PopoverContent>
            </Popover>
            <Divider />
            <ToolButton title="Undo" disabled={!state.canUndo} onClick={() => chain().undo().run()}><Undo2 className="h-4 w-4" /></ToolButton>
            <ToolButton title="Redo" disabled={!state.canRedo} onClick={() => chain().redo().run()}><Redo2 className="h-4 w-4" /></ToolButton>
          </>)}

          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
            <Button type="button" size="sm" variant={mode === 'edit' ? 'secondary' : 'ghost'} className="h-8 px-2" onClick={() => switchMode('edit')}>
              <Pencil className="mr-1 h-4 w-4" /> Edit
            </Button>
            <Button type="button" size="sm" variant={mode === 'html' ? 'secondary' : 'ghost'} className="h-8 px-2" onClick={() => switchMode('html')} title="Paste or edit raw HTML">
              <Code2 className="mr-1 h-4 w-4" /> HTML
            </Button>
            <Button type="button" size="sm" variant={mode === 'mobile' ? 'secondary' : 'ghost'} className="h-8 px-2" onClick={() => switchMode('mobile')}>
              <Eye className="mr-1 h-4 w-4" /><Smartphone className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" variant={mode === 'desktop' ? 'secondary' : 'ghost'} className="h-8 px-2" onClick={() => switchMode('desktop')}>
              <Eye className="mr-1 h-4 w-4" /><Monitor className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" className="h-8" disabled={!productId || saving || !dirty} onClick={save}
              title={productId ? 'Save description' : 'Save the product first; the form Save includes the description'}>
              {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
              {dirty ? 'Save' : 'Saved'}
            </Button>
          </div>
        </div>
        {mode === 'edit' && state.image && <ImageControls editor={editor} />}
        {mode === 'edit' && state.table && <TableControls editor={editor} />}
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadImage(file); }} />

      <div className={cn(mode !== 'edit' && 'hidden')}>
        <EditorContent editor={editor} />
      </div>

      {mode === 'html' && (
        <div className="space-y-1.5 p-3">
          <textarea
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            rows={20}
            spellCheck={false}
            aria-label="Description HTML"
            placeholder="<h2>শিরোনাম</h2>&#10;<p>বিবরণ…</p>"
            className="min-h-[28rem] w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-[13px] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p className="text-[11px] text-muted-foreground">
            HTML এখানে পেস্ট করুন; Save করলে নিরাপদ ট্যাগগুলোই থাকবে (script ইত্যাদি বাদ যাবে)। ট্যাগ ছাড়া লেখা হলে লাইন ব্রেকসহ সাধারণ লেখা হিসেবে দেখাবে।
          </p>
        </div>
      )}

      {(mode === 'mobile' || mode === 'desktop') && (
        <div className="bg-muted/40 p-4">
          <div className={cn('mx-auto rounded-lg border bg-background p-4 shadow-sm', mode === 'mobile' ? 'w-[375px] max-w-full' : 'max-w-5xl')}>
            <p className="mb-3 text-xs text-muted-foreground">{mode === 'mobile' ? 'Mobile preview · 375px' : 'Desktop preview'}</p>
            {previewHtml ? (
              <PreviewFrame html={previewHtml} />
            ) : (
              <p className="text-sm text-muted-foreground">No description available</p>
            )}
          </div>
        </div>
      )}
      <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
        ড্রাফট প্রতি ১০ সেকেন্ডে এই ব্রাউজারে সেভ হয়। ছবি আপলোডের আগে 1200px-এ ছোট করে WebP করা হয়।
      </p>
    </div>
  );
};

export default ProductDescriptionEditor;
