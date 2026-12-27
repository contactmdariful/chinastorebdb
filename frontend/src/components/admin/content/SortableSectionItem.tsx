import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { sectionCategorySlug } from '@/hooks/useHomepageSections';
import { sectionType } from '@/lib/homepageSections';
import { sectionKindLabel } from './SectionEditModal';
import { HomepageSection } from '@/hooks/useHomepageSections';

interface SortableSectionItemProps {
  section: HomepageSection;
  onToggleVisibility: (id: string, currentValue: boolean) => void;
  onEdit: (section: HomepageSection) => void;
  /** Category rows only (built-in sections can be hidden, not deleted). */
  onDelete?: (section: HomepageSection) => void;
}

const SortableSectionItem = ({ section, onToggleVisibility, onEdit, onDelete }: SortableSectionItemProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between p-4 border rounded-lg bg-background ${
        isDragging ? 'shadow-lg ring-2 ring-primary' : ''
      }`}
    >
      <div className="flex items-center gap-4">
        <button
          className="cursor-grab active:cursor-grabbing touch-none"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-5 w-5 text-muted-foreground" />
        </button>
        <div>
          <h3 className="font-medium">{section.title_en || sectionKindLabel(section)}</h3>
          <p className="text-xs text-muted-foreground">{sectionKindLabel(section)}{sectionCategorySlug(section) ? ` · ${sectionCategorySlug(section)}` : ''}</p>
          {section.subtitle_en && (
            <p className="text-xs text-muted-foreground mt-1">{section.subtitle_en}</p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onEdit(section)}
          title="Edit section"
        >
          <Pencil className="h-4 w-4" />
        </Button>
        {onDelete && sectionType(section) && (
          <Button variant="ghost" size="icon" onClick={() => onDelete(section)} title="Delete row" aria-label="Delete row">
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        )}
        <div className="flex items-center gap-2">
          {section.is_visible ? (
            <Eye className="h-4 w-4 text-primary" />
          ) : (
            <EyeOff className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="text-sm hidden sm:inline">
            {section.is_visible ? 'Visible' : 'Hidden'}
          </span>
        </div>
        <Switch
          checked={section.is_visible}
          onCheckedChange={() => onToggleVisibility(section.id, section.is_visible)}
        />
      </div>
    </div>
  );
};

export default SortableSectionItem;
