import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import RichTextEditor from '@/components/admin/RichTextEditor';
import { Switch } from '@/components/ui/switch';
import { useStaticPages, useCreateStaticPage, useUpdateStaticPage, useDeleteStaticPage, StaticPage } from '@/hooks/useStaticPages';
import { toast } from 'sonner';
import { Plus, Trash2, Edit, Save, X, Eye, FileText } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const StaticPages = () => {
  const { data: pages, isLoading } = useStaticPages();
  const createPage = useCreateStaticPage();
  const updatePage = useUpdateStaticPage();
  const deletePage = useDeleteStaticPage();
  
  const [editingPage, setEditingPage] = useState<StaticPage | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [htmlMode, setHtmlMode] = useState(false);
  
  const [formData, setFormData] = useState({
    slug: '',
    title_en: '',
    content_en: '',
    meta_title_en: '',
    meta_description_en: '',
    is_published: false,
  });

  const resetForm = () => {
    setFormData({
      slug: '',
      title_en: '',
      content_en: '',
      meta_title_en: '',
      meta_description_en: '',
      is_published: false,
    });
  };

  const handleEdit = (page: StaticPage) => {
    setEditingPage(page);
    setFormData({
      slug: page.slug,
      title_en: page.title_en,
      content_en: page.content_en || '',
      meta_title_en: page.meta_title_en || '',
      meta_description_en: page.meta_description_en || '',
      is_published: page.is_published,
    });
  };

  const handleSave = async () => {
    if (!formData.slug || !formData.title_en) {
      toast.error('Slug and English title are required');
      return;
    }

    try {
      if (editingPage) {
        await updatePage.mutateAsync({
          id: editingPage.id,
          updates: formData,
        });
        toast.success('Page updated');
        setEditingPage(null);
      } else {
        await createPage.mutateAsync(formData);
        toast.success('Page created');
        setIsCreating(false);
      }
      resetForm();
    } catch {
      toast.error('Failed to save page');
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    
    try {
      await deletePage.mutateAsync(deleteId);
      toast.success('Page deleted');
      setDeleteId(null);
    } catch {
      toast.error('Failed to delete page');
    }
  };

  const handleTogglePublish = async (page: StaticPage) => {
    try {
      await updatePage.mutateAsync({
        id: page.id,
        updates: { is_published: !page.is_published },
      });
      toast.success(page.is_published ? 'Page unpublished' : 'Page published');
    } catch {
      toast.error('Failed to update page');
    }
  };

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Static Pages</h1>
            <p className="text-muted-foreground">Manage static pages like About Us, Privacy Policy, etc.</p>
          </div>
          <Button onClick={() => { resetForm(); setIsCreating(true); }}>
            <Plus className="h-4 w-4 mr-2" />
            Add Page
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {pages?.map((page) => (
            <Card key={page.id}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 flex-1">
                  <FileText className="h-8 w-8 text-muted-foreground hidden sm:block" />
                  <div className="min-w-0">
                    <h3 className="font-medium truncate">{page.title_en}</h3>
                    <p className="text-sm text-muted-foreground">/{page.slug}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm ${page.is_published ? 'text-primary' : 'text-muted-foreground'}`}>
                      {page.is_published ? 'Published' : 'Draft'}
                    </span>
                    <Switch
                      checked={page.is_published}
                      onCheckedChange={() => handleTogglePublish(page)}
                    />
                  </div>
                  <Button variant="outline" size="sm" onClick={() => handleEdit(page)}>
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDeleteId(page.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          
          {(!pages || pages.length === 0) && (
            <Card>
              <CardContent className="py-12 text-center">
                <FileText className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                <p className="text-muted-foreground">No pages yet. Create your first page.</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Edit/Create Dialog */}
      <Dialog open={!!editingPage || isCreating} onOpenChange={(open) => {
        if (!open) {
          setEditingPage(null);
          setIsCreating(false);
          resetForm();
        }
      }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto w-[95vw] sm:w-auto">
          <DialogHeader>
            <DialogTitle>{editingPage ? 'Edit Page' : 'Create Page'}</DialogTitle>
          </DialogHeader>
          
          <Tabs defaultValue="content" className="space-y-4">
            <TabsList>
              <TabsTrigger value="content">Content</TabsTrigger>
              <TabsTrigger value="seo">SEO</TabsTrigger>
            </TabsList>

            <TabsContent value="content" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Slug</Label>
                  <Input
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/\s+/g, '-') })}
                    placeholder="about-us"
                    disabled={!!editingPage}
                  />
                </div>
                <div className="flex items-center gap-2 pt-6">
                  <Switch
                    checked={formData.is_published}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_published: checked })}
                  />
                  <Label>Published</Label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Title</Label>
                <Input
                  value={formData.title_en}
                  onChange={(e) => setFormData({ ...formData, title_en: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Content</Label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setHtmlMode((v) => !v)}>
                    {htmlMode ? 'Visual editor' : 'Edit HTML'}
                  </Button>
                </div>
                {htmlMode ? (
                  <Textarea
                    value={formData.content_en}
                    onChange={(e) => setFormData((prev) => ({ ...prev, content_en: e.target.value }))}
                    rows={14}
                    className="font-mono text-xs"
                  />
                ) : (
                  <RichTextEditor
                    value={formData.content_en}
                    onChange={(html) => setFormData((prev) => ({ ...prev, content_en: html }))}
                    placeholder="Write the page…"
                  />
                )}
                <p className="text-xs text-muted-foreground">This is exactly what the page shows (published pages only). Title, text and SEO all come from here.</p>
              </div>
            </TabsContent>

            <TabsContent value="seo" className="space-y-4">
              <div className="space-y-2">
                <Label>Meta Title</Label>
                <Input
                  value={formData.meta_title_en}
                  onChange={(e) => setFormData({ ...formData, meta_title_en: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Meta Description</Label>
                <Textarea
                  value={formData.meta_description_en}
                  onChange={(e) => setFormData({ ...formData, meta_description_en: e.target.value })}
                  rows={3}
                />
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => { setEditingPage(null); setIsCreating(false); resetForm(); }}>
              <X className="h-4 w-4 mr-2" />
              Cancel
            </Button>
            <Button onClick={handleSave}>
              <Save className="h-4 w-4 mr-2" />
              Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Page?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
};

export default StaticPages;
