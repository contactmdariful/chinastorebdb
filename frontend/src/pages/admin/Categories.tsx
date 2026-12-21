import { useState } from 'react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Plus, Pencil, Trash2, ChevronRight, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import CategoryForm from '@/components/admin/CategoryForm';
import type { Category, CategoryType } from '@/types/database';

const Categories = () => {
  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const queryClient = useQueryClient();

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data as Category[];
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ categoryId, isActive }: { categoryId: string; isActive: boolean }) => {
      const { error } = await supabase
        .from('categories')
        .update({ is_active: isActive })
        .eq('id', categoryId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-categories'] }),
    onError: () => toast.error('Failed to update category status'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (categoryId: string) => {
      const { count } = await supabase
        .from('product_categories')
        .select('*', { count: 'exact', head: true })
        .eq('category_id', categoryId);
      if (count && count > 0) throw new Error(`Cannot delete: ${count} products use this category`);

      // Also check if it has children
      const { count: childCount } = await supabase
        .from('categories')
        .select('*', { count: 'exact', head: true })
        .eq('parent_id', categoryId);
      if (childCount && childCount > 0) throw new Error(`Cannot delete: has ${childCount} subcategories`);

      const { error } = await supabase.from('categories').delete().eq('id', categoryId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      toast.success('Category deleted');
    },
    onError: (error: Error) => toast.error(error.message || 'Failed to delete category'),
  });

  const handleEdit = (category: Category) => {
    setEditingCategory(category);
    setFormOpen(true);
  };

  const handleDelete = (category: Category) => {
    if (confirm(`Are you sure you want to delete "${category.name_en}"?`)) {
      deleteMutation.mutate(category.id);
    }
  };

  const handleFormClose = () => {
    setFormOpen(false);
    setEditingCategory(null);
  };

  const handleFormSuccess = () => {
    handleFormClose();
    queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
  };

  // Build tree: parent categories with their children
  const parentCategories = categories.filter((c) => !c.parent_id);
  const getChildren = (parentId: string) => categories.filter((c) => c.parent_id === parentId);

  const renderCategoryRow = (category: Category, isChild = false) => (
    <TableRow key={category.id}>
      <TableCell>
        <div className="h-10 w-10 rounded-md overflow-hidden bg-muted flex items-center justify-center">
          {category.image_url ? (
            <img src={adminThumbUrl(category.image_url, 40)} alt={category.name_en} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </TableCell>
      <TableCell className="font-medium">
        <div className="flex items-center gap-2">
          {isChild && <ChevronRight className="h-3 w-3 text-muted-foreground ml-4" />}
          <span className={isChild ? 'text-muted-foreground' : 'font-semibold'}>
            {category.name_en}
          </span>
        </div>
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        {isChild
          ? parentCategories.find((p) => p.id === category.parent_id)?.name_en || '-'
          : '-'}
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <code className="text-sm bg-muted px-2 py-1 rounded">{category.slug}</code>
      </TableCell>
      <TableCell className="hidden sm:table-cell">{category.sort_order}</TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <Switch
            checked={category.is_active}
            onCheckedChange={(checked) =>
              toggleActiveMutation.mutate({ categoryId: category.id, isActive: checked })
            }
          />
          <Badge variant={category.is_active ? 'default' : 'secondary'}>
            {category.is_active ? 'Active' : 'Inactive'}
          </Badge>
        </div>
      </TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => handleEdit(category)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleDelete(category)}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Categories</h1>
            <p className="text-muted-foreground">Manage product categories and subcategories</p>
          </div>
          <Button onClick={() => { setEditingCategory(null); setFormOpen(true); }} className="w-full sm:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Add Category
          </Button>
        </div>

        <div className="border rounded-lg overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Image</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">Parent</TableHead>
                <TableHead className="hidden md:table-cell">Slug</TableHead>
                <TableHead className="hidden sm:table-cell">Order</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8">Loading categories...</TableCell>
                </TableRow>
              ) : parentCategories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    No categories found
                  </TableCell>
                </TableRow>
              ) : (
                parentCategories.map((parent) => (
                  <>
                    {renderCategoryRow(parent, false)}
                    {getChildren(parent.id).map((child) => renderCategoryRow(child, true))}
                  </>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCategory ? 'Edit Category' : 'Add Category'}</DialogTitle>
          </DialogHeader>
          <CategoryForm
            category={editingCategory}
            defaultType="product_type"
            onSuccess={handleFormSuccess}
            onCancel={handleFormClose}
          />
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
};

export default Categories;
