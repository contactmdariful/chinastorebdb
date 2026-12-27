import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { HomepageSection, sectionCategorySlug } from '@/hooks/useHomepageSections';
import type { Json } from '@/integrations/supabase/types';
import { BANNER_PLACEMENTS, CUSTOM_SECTION_TYPES, HERO_PLACEMENT, bannerColumns, safeLink, sectionSettings, sectionType, type CustomSectionType } from '@/lib/homepageSections';

interface SectionEditModalProps {
  /** null with `creating` = a new row. */
  section: HomepageSection | null;
  creating?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (id: string | null, updates: Partial<HomepageSection>) => Promise<void>;
  isSaving: boolean;
}

const BUILT_IN: Record<string, string> = {
  category_showcase: 'Category slider',
  featured_products: 'Featured products (8)',
  new_arrivals: 'Newest products (8)',
};

export function sectionKindLabel(section: HomepageSection) {
  if (BUILT_IN[section.section_key]) return BUILT_IN[section.section_key];
  const type = sectionType(section);
  if (type === 'banner_row') return 'Banner row';
  if (type === 'rich_text') return 'Text block';
  return sectionCategorySlug(section) ? 'Category products (8)' : section.section_key;
}

const ROW_PLACEMENTS = BANNER_PLACEMENTS.filter((p) => p.value !== HERO_PLACEMENT);

const SectionEditModal = ({ section, creating = false, open, onOpenChange, onSave, isSaving }: SectionEditModalProps) => {
  const [formData, setFormData] = useState({
    title_en: '', subtitle_en: '', category_slug: '', placement: ROW_PLACEMENTS[0].value as string, columns: '1',
    body: '', button_label: '', button_url: '',
  });
  const [newType, setNewType] = useState<CustomSectionType>('category_products');
  const kind: CustomSectionType | null = creating ? newType : section ? sectionType(section) : null;
  const isCategory = kind === 'category_products';

  const { data: categories = [] } = useQuery({
    queryKey: ['homepage-section-categories'],
    enabled: open && isCategory,
    queryFn: async () => {
      const { data, error } = await supabase.from('categories').select('id, name_en, slug').eq('is_active', true).order('name_en');
      if (error) throw error;
      return (data || []) as { id: string; name_en: string; slug: string }[];
    },
  });

  useEffect(() => {
    if (!open) return;
    const st = section ? sectionSettings(section) : null;
    setNewType('category_products');
    setFormData({
      title_en: section?.title_en || '',
      subtitle_en: section?.subtitle_en || '',
      category_slug: (section && sectionCategorySlug(section)) || '',
      placement: st?.placement && ROW_PLACEMENTS.some((p) => p.value === st.placement) ? st.placement : ROW_PLACEMENTS[0].value,
      columns: String(bannerColumns(st)),
      body: st?.body || '',
      button_label: st?.button_label || '',
      button_url: st?.button_url || '',
    });
  }, [section, open]);

  const linkOk = !formData.button_url.trim() || !!safeLink(formData.button_url);
  const canSave = (!isCategory || !!formData.category_slug)
    && (kind !== 'rich_text' || (!!(formData.title_en.trim() || formData.body.trim()) && linkOk));
  const handleSave = async () => {
    const cat = categories.find((c) => c.slug === formData.category_slug);
    const updates: Partial<HomepageSection> = {
      title_en: formData.title_en.trim() || (isCategory ? cat?.name_en || null : kind ? '' : null),
      subtitle_en: formData.subtitle_en.trim() || null,
    };
    if (isCategory) updates.settings = { type: 'category_products', category_slug: formData.category_slug, category_id: cat?.id ?? null } as Json;
    if (kind === 'banner_row') updates.settings = { type: 'banner_row', placement: formData.placement, columns: Number(formData.columns) } as Json;
    if (kind === 'rich_text') {
      updates.settings = {
        type: 'rich_text', body: formData.body.trim(), button_label: formData.button_label.trim(), button_url: formData.button_url.trim(),
      } as Json;
    }
    await onSave(section?.id ?? null, updates);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{creating ? 'Add a row to the home page' : `Edit: ${section ? sectionKindLabel(section) : ''}`}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {creating && (
            <div className="space-y-2">
              <Label>Row type</Label>
              <Select value={newType} onValueChange={(v) => setNewType(v as CustomSectionType)}>
                <SelectTrigger aria-label="Row type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CUSTOM_SECTION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{CUSTOM_SECTION_TYPES.find((t) => t.value === newType)?.hint}</p>
            </div>
          )}
          {isCategory && (
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={formData.category_slug} onValueChange={(v) => setFormData((f) => ({ ...f, category_slug: v }))}>
                <SelectTrigger aria-label="Category"><SelectValue placeholder="Choose a category" /></SelectTrigger>
                <SelectContent>
                  {categories.map((c) => <SelectItem key={c.id} value={c.slug}>{c.name_en}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Shows 8 products of this category (4 per row on a computer, 2 on a phone) with “View all” to the category page.</p>
            </div>
          )}
          {kind === 'banner_row' && (
            <>
              <div className="space-y-2">
                <Label>Show banners placed in</Label>
                <Select value={formData.placement} onValueChange={(v) => setFormData((f) => ({ ...f, placement: v }))}>
                  <SelectTrigger aria-label="Banner placement"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROW_PLACEMENTS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Pick the same placement when you add a banner in Online Store → Banners. The row is hidden while it has no banner.</p>
              </div>
              <div className="space-y-2">
                <Label>Banners side by side</Label>
                <Select value={formData.columns} onValueChange={(v) => setFormData((f) => ({ ...f, columns: v }))}>
                  <SelectTrigger aria-label="Banners side by side"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 (full width)</SelectItem>
                    <SelectItem value="2">2 in a row</SelectItem>
                    <SelectItem value="3">3 in a row</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor="title_en">Title</Label>
            <Input id="title_en" value={formData.title_en}
              onChange={(e) => setFormData((f) => ({ ...f, title_en: e.target.value }))}
              placeholder={isCategory ? 'Empty = the category name' : kind === 'banner_row' ? 'Optional' : 'Section title'} />
          </div>
          {kind !== 'banner_row' && (
            <div className="space-y-2">
              <Label htmlFor="subtitle_en">Subtitle</Label>
              <Input id="subtitle_en" value={formData.subtitle_en}
                onChange={(e) => setFormData((f) => ({ ...f, subtitle_en: e.target.value }))}
                placeholder="Optional" />
            </div>
          )}
          {kind === 'rich_text' && (
            <>
              <div className="space-y-2">
                <Label htmlFor="body">Text</Label>
                <Textarea id="body" rows={4} value={formData.body} maxLength={1000}
                  onChange={(e) => setFormData((f) => ({ ...f, body: e.target.value }))}
                  placeholder="A few lines about your shop, an offer, a promise" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="button_label">Button text</Label>
                  <Input id="button_label" value={formData.button_label} maxLength={40}
                    onChange={(e) => setFormData((f) => ({ ...f, button_label: e.target.value }))} placeholder="Optional" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="button_url">Button link</Label>
                  <Input id="button_url" value={formData.button_url}
                    onChange={(e) => setFormData((f) => ({ ...f, button_url: e.target.value }))} placeholder="/shop or https://…" />
                </div>
              </div>
              {!linkOk && <p className="text-xs text-destructive">The link must start with / or https://</p>}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={isSaving || !canSave}>
            <Save className="mr-2 h-4 w-4" />
            {isSaving ? 'Saving...' : creating ? 'Add row' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SectionEditModal;
