import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { HomepageSection, sectionCategorySlug } from '@/hooks/useHomepageSections';
import type { Json } from '@/integrations/supabase/types';

interface SectionEditModalProps {
  /** null with `creating` = a new category row. */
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
  return BUILT_IN[section.section_key] || (sectionCategorySlug(section) ? 'Category products (8)' : section.section_key);
}

const SectionEditModal = ({ section, creating = false, open, onOpenChange, onSave, isSaving }: SectionEditModalProps) => {
  const [formData, setFormData] = useState({ title_en: '', subtitle_en: '', category_slug: '' });
  const isCategory = creating || (!!section && !!sectionCategorySlug(section));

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
    setFormData({
      title_en: section?.title_en || '',
      subtitle_en: section?.subtitle_en || '',
      category_slug: (section && sectionCategorySlug(section)) || '',
    });
  }, [section, open]);

  const canSave = !isCategory || !!formData.category_slug;
  const handleSave = async () => {
    const cat = categories.find((c) => c.slug === formData.category_slug);
    const updates: Partial<HomepageSection> = {
      title_en: formData.title_en.trim() || (isCategory ? cat?.name_en || null : null),
      subtitle_en: formData.subtitle_en.trim() || null,
    };
    if (isCategory) updates.settings = { type: 'category_products', category_slug: formData.category_slug, category_id: cat?.id ?? null } as Json;
    await onSave(section?.id ?? null, updates);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{creating ? 'Add a category row' : `Edit: ${section ? sectionKindLabel(section) : ''}`}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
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
          <div className="space-y-2">
            <Label htmlFor="title_en">Title</Label>
            <Input id="title_en" value={formData.title_en}
              onChange={(e) => setFormData((f) => ({ ...f, title_en: e.target.value }))}
              placeholder={isCategory ? 'Empty = the category name' : 'Section title'} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subtitle_en">Subtitle</Label>
            <Input id="subtitle_en" value={formData.subtitle_en}
              onChange={(e) => setFormData((f) => ({ ...f, subtitle_en: e.target.value }))}
              placeholder="Optional" />
          </div>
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
