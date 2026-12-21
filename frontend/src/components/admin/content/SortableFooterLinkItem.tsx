import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Trash2, Pencil, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FooterLink } from '@/hooks/useFooterSettings';

interface SortableFooterLinkItemProps {
  link: FooterLink;
  onDelete: (id: string) => void;
  onUpdate: (id: string, updates: Partial<FooterLink>) => void;
}

const SortableFooterLinkItem = ({ link, onDelete, onUpdate }: SortableFooterLinkItemProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState({
    title_en: link.title_en,
    url: link.url,
    group_name_en: link.group_name_en,
  });

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: link.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const handleSave = () => {
    onUpdate(link.id, editData);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditData({ title_en: link.title_en, url: link.url, group_name_en: link.group_name_en });
    setIsEditing(false);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between p-3 border rounded-lg bg-background ${
        isDragging ? 'shadow-lg ring-2 ring-primary' : ''
      }`}
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          className="cursor-grab active:cursor-grabbing touch-none shrink-0"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </button>

        {isEditing ? (
          <div className="flex flex-col sm:flex-row gap-2 flex-1 min-w-0">
            <Input
              value={editData.group_name_en}
              onChange={(e) => setEditData({ ...editData, group_name_en: e.target.value })}
              placeholder="Group"
              className="h-8 text-sm"
            />
            <Input
              value={editData.title_en}
              onChange={(e) => setEditData({ ...editData, title_en: e.target.value })}
              placeholder="Title"
              className="h-8 text-sm"
            />
            <Input
              value={editData.url}
              onChange={(e) => setEditData({ ...editData, url: e.target.value })}
              placeholder="URL"
              className="h-8 text-sm"
            />
          </div>
        ) : (
          <div className="min-w-0">
            <p className="font-medium truncate">{link.title_en}</p>
            <p className="text-sm text-muted-foreground truncate">{link.url}</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0 ml-2">
        {isEditing ? (
          <>
            <Button variant="ghost" size="icon" onClick={handleSave}>
              <Check className="h-4 w-4 text-green-600" />
            </Button>
            <Button variant="ghost" size="icon" onClick={handleCancel}>
              <X className="h-4 w-4 text-muted-foreground" />
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="icon" onClick={() => setIsEditing(true)}>
              <Pencil className="h-4 w-4 text-muted-foreground" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => onDelete(link.id)}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default SortableFooterLinkItem;
