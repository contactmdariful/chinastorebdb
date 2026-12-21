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
import { Skeleton } from '@/components/ui/skeleton';
import { useHomepageSections, useUpdateHomepageSection, useReorderHomepageSections, useCreateHomepageSection, useDeleteHomepageSection, HomepageSection } from '@/hooks/useHomepageSections';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import SortableSectionItem from './SortableSectionItem';
import SectionEditModal from './SectionEditModal';

const HomepageSectionsTab = () => {
  const { data: sections, isLoading } = useHomepageSections();
  const updateSection = useUpdateHomepageSection();
  const reorderSections = useReorderHomepageSections();
  const createSection = useCreateHomepageSection();
  const deleteSection = useDeleteHomepageSection();
  const [creating, setCreating] = useState(false);
  const [localSections, setLocalSections] = useState<HomepageSection[] | null>(null);
  const [editingSection, setEditingSection] = useState<HomepageSection | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Use local state for immediate UI feedback, fall back to server data
  const displaySections = localSections ?? sections;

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

  const handleToggleVisibility = async (id: string, currentValue: boolean) => {
    try {
      await updateSection.mutateAsync({ id, updates: { is_visible: !currentValue } });
      toast.success('Section visibility updated');
    } catch {
      toast.error('Failed to update section');
    }
  };

  const handleAdd = () => {
    setCreating(true);
    setEditingSection(null);
    setIsEditModalOpen(true);
  };

  const handleDelete = async (section: HomepageSection) => {
    if (!window.confirm(`Delete the row "${section.title_en || section.section_key}" from the home page?`)) return;
    try {
      await deleteSection.mutateAsync(section.id);
      toast.success('Row deleted');
    } catch {
      toast.error('Failed to delete row');
    }
  };

  const handleEdit = (section: HomepageSection) => {
    setCreating(false);
    setEditingSection(section);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (id: string | null, updates: Partial<HomepageSection>) => {
    try {
      if (!id) {
        const nextOrder = Math.max(-1, ...(displaySections ?? []).map((s) => s.sort_order)) + 1;
        await createSection.mutateAsync({ title_en: updates.title_en || 'Products', subtitle_en: updates.subtitle_en ?? null, sort_order: nextOrder, settings: updates.settings ?? {} });
        toast.success('Row added — drag it to where it should appear');
        return;
      }
      await updateSection.mutateAsync({ id, updates });
      toast.success('Section updated successfully');
    } catch {
      toast.error('Failed to update section');
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id && displaySections) {
      const oldIndex = displaySections.findIndex((s) => s.id === active.id);
      const newIndex = displaySections.findIndex((s) => s.id === over.id);

      const newSections = arrayMove(displaySections, oldIndex, newIndex);
      
      // Update local state immediately for smooth UX
      setLocalSections(newSections);

      // Prepare updates with new sort orders
      const updates = newSections.map((section, index) => ({
        id: section.id,
        sort_order: index,
      }));

      try {
        await reorderSections.mutateAsync(updates);
        toast.success('Section order updated');
        setLocalSections(null); // Clear local state to use server data
      } catch {
        toast.error('Failed to update order');
        setLocalSections(null); // Revert to server data
      }
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Homepage Sections</CardTitle>
              <CardDescription>
                Drag to reorder. Edit to change the title. Switch off to hide. Add a row for any category (8 products, “View all” opens the category).
              </CardDescription>
            </div>
            <Button onClick={handleAdd}><Plus className="mr-1 h-4 w-4" />Add category row</Button>
          </div>
        </CardHeader>
        <CardContent>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={displaySections?.map((s) => s.id) ?? []}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-3">
                {displaySections?.map((section) => (
                  <SortableSectionItem
                    key={section.id}
                    section={section}
                    onToggleVisibility={handleToggleVisibility}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </CardContent>
      </Card>

      <SectionEditModal
        section={editingSection}
        creating={creating}
        open={isEditModalOpen}
        onOpenChange={setIsEditModalOpen}
        onSave={handleSaveEdit}
        isSaving={updateSection.isPending || createSection.isPending}
      />
    </>
  );
};

export default HomepageSectionsTab;
