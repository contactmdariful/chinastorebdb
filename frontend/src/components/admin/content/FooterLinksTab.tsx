import { useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useFooterLinks, useCreateFooterLink, useDeleteFooterLink, useReorderFooterLinks, useUpdateFooterLink, FooterLink } from '@/hooks/useFooterSettings';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import SortableFooterLinkItem from './SortableFooterLinkItem';

const FooterLinksTab = () => {
  const { data: links, isLoading } = useFooterLinks();
  const createLink = useCreateFooterLink();
  const deleteLink = useDeleteFooterLink();
  const reorderLinks = useReorderFooterLinks();
  const updateLink = useUpdateFooterLink();
  
  const [localLinks, setLocalLinks] = useState<FooterLink[] | null>(null);
  const [newLink, setNewLink] = useState({
    group_name_en: 'Quick Links',
    title_en: '',
    url: '',
    sort_order: 0,
    is_active: true,
  });

  const displayLinks = localLinks ?? links;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleAddLink = async () => {
    if (!newLink.title_en || !newLink.url) {
      toast.error('Title and URL are required');
      return;
    }
    
    try {
      await createLink.mutateAsync(newLink);
      setNewLink({
        group_name_en: 'Quick Links',
        title_en: '',
        url: '',
        sort_order: 0,
        is_active: true,
      });
      toast.success('Link added');
    } catch {
      toast.error('Failed to add link');
    }
  };

  const handleDeleteLink = async (id: string) => {
    try {
      await deleteLink.mutateAsync(id);
      toast.success('Link deleted');
    } catch {
      toast.error('Failed to delete link');
    }
  };

  const handleUpdateLink = async (id: string, updates: Partial<FooterLink>) => {
    try {
      await updateLink.mutateAsync({ id, updates });
      toast.success('Link updated');
    } catch {
      toast.error('Failed to update link');
    }
  };

  const handleDragEnd = async (event: DragEndEvent, groupLinks: FooterLink[]) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = groupLinks.findIndex((l) => l.id === active.id);
      const newIndex = groupLinks.findIndex((l) => l.id === over.id);

      const reorderedGroupLinks = arrayMove(groupLinks, oldIndex, newIndex);
      
      // Update local state for the entire links array
      if (displayLinks) {
        const otherLinks = displayLinks.filter(l => !groupLinks.some(gl => gl.id === l.id));
        const newAllLinks = [...otherLinks, ...reorderedGroupLinks];
        setLocalLinks(newAllLinks);
      }

      // Prepare updates with new sort orders
      const updates = reorderedGroupLinks.map((link, index) => ({
        id: link.id,
        sort_order: index,
      }));

      try {
        await reorderLinks.mutateAsync(updates);
        toast.success('Link order updated');
        setLocalLinks(null);
      } catch {
        toast.error('Failed to update order');
        setLocalLinks(null);
      }
    }
  };

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  // Group links by group_name
  const groupedLinks = displayLinks?.reduce((acc, link) => {
    const group = link.group_name_en;
    if (!acc[group]) acc[group] = [];
    acc[group].push(link);
    return acc;
  }, {} as Record<string, FooterLink[]>);

  return (
    <div className="space-y-6">
      {/* Add New Link */}
      <Card>
        <CardHeader>
          <CardTitle>Add New Footer Link</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Group Name (EN)</Label>
              <Input
                value={newLink.group_name_en}
                onChange={(e) => setNewLink({ ...newLink, group_name_en: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Title (EN)</Label>
              <Input
                value={newLink.title_en}
                onChange={(e) => setNewLink({ ...newLink, title_en: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>URL</Label>
              <Input
                value={newLink.url}
                onChange={(e) => setNewLink({ ...newLink, url: e.target.value })}
                placeholder="/about-us or https://..."
              />
            </div>
            <div className="flex items-end">
              <Button onClick={handleAddLink} disabled={createLink.isPending}>
                <Plus className="h-4 w-4 mr-2" />
                Add Link
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Existing Links */}
      <Card>
        <CardHeader>
          <CardTitle>Footer Links</CardTitle>
          <CardDescription>Drag to reorder links within each group</CardDescription>
        </CardHeader>
        <CardContent>
          {Object.entries(groupedLinks || {}).map(([group, groupLinks]) => (
            <div key={group} className="mb-6">
              <h3 className="font-medium mb-3">{group}</h3>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={(event) => handleDragEnd(event, groupLinks)}
              >
                <SortableContext
                  items={groupLinks.map((l) => l.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2">
                    {groupLinks.map((link) => (
                      <SortableFooterLinkItem
                        key={link.id}
                        link={link}
                        onDelete={handleDeleteLink}
                        onUpdate={handleUpdateLink}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          ))}
          
          {(!displayLinks || displayLinks.length === 0) && (
            <p className="text-muted-foreground text-center py-8">
              No footer links yet. Add one above.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default FooterLinksTab;
