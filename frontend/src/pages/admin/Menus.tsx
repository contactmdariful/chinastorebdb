import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { Plus, Edit, Trash2, Loader2, GripVertical, Menu as MenuIcon, Link as LinkIcon } from 'lucide-react';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers' ;

interface Menu {
  id: string;
  name: string;
  location: string;
  is_active: boolean;
  created_at: string;
}

interface MenuItem {
  id: string;
  menu_id: string;
  title_en: string;
  url: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
}

const SortableRow = ({ item, onEdit, onDelete }: { item: MenuItem; onEdit: (item: MenuItem) => void; onDelete: (id: string) => void }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <TableRow ref={setNodeRef} style={style}>
      <TableCell>
        <button {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing touch-none p-1">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </button>
      </TableCell>
      <TableCell className="font-medium">{item.title_en}</TableCell>
      <TableCell className="font-mono text-sm">{item.url}</TableCell>
      <TableCell>
        <Badge variant={item.is_active ? 'default' : 'secondary'}>
          {item.is_active ? 'Active' : 'Inactive'}
        </Badge>
      </TableCell>
      <TableCell className="text-right">
        <Button variant="ghost" size="icon" onClick={() => onEdit(item)}>
          <Edit className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => { if (confirm('Delete this item?')) onDelete(item.id); }}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </TableCell>
    </TableRow>
  );
};

const Menus = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedMenu, setSelectedMenu] = useState<Menu | null>(null);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  
  const [menuName, setMenuName] = useState('');
  const [menuLocation, setMenuLocation] = useState('header');
  const [menuActive, setMenuActive] = useState(true);
  
  const [itemTitleEn, setItemTitleEn] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemActive, setItemActive] = useState(true);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const { data: menus, isLoading: loadingMenus } = useQuery({
    queryKey: ['admin-menus'],
    queryFn: async () => {
      const { data, error } = await supabase.from('menus').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as Menu[];
    },
  });

  const { data: menuItems, isLoading: loadingItems } = useQuery({
    queryKey: ['admin-menu-items', selectedMenu?.id],
    queryFn: async () => {
      if (!selectedMenu) return [];
      const { data, error } = await supabase.from('menu_items').select('*').eq('menu_id', selectedMenu.id).order('sort_order', { ascending: true });
      if (error) throw error;
      return data as MenuItem[];
    },
    enabled: !!selectedMenu,
  });

  const saveMenuMutation = useMutation({
    mutationFn: async (menu: { name: string; location: string; is_active: boolean }) => {
      if (editingMenu) {
        const { error } = await supabase.from('menus').update(menu).eq('id', editingMenu.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('menus').insert([menu]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-menus'] });
      toast({ title: editingMenu ? 'Menu updated' : 'Menu created' });
      resetMenuForm();
    },
    onError: (error) => toast({ title: 'Error saving menu', description: error.message, variant: 'destructive' }),
  });

  const deleteMenuMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('menus').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-menus'] });
      if (selectedMenu) setSelectedMenu(null);
      toast({ title: 'Menu deleted' });
    },
    onError: (error) => toast({ title: 'Error deleting menu', description: error.message, variant: 'destructive' }),
  });

  const saveItemMutation = useMutation({
    mutationFn: async (item: { menu_id: string; title_en: string; url: string; is_active: boolean }) => {
      if (editingItem) {
        const { error } = await supabase.from('menu_items').update({ title_en: item.title_en, url: item.url, is_active: item.is_active }).eq('id', editingItem.id);
        if (error) throw error;
      } else {
        const sortOrder = menuItems?.length || 0;
        const { error } = await supabase.from('menu_items').insert([{ ...item, sort_order: sortOrder }]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-menu-items', selectedMenu?.id] });
      toast({ title: editingItem ? 'Menu item updated' : 'Menu item added' });
      resetItemForm();
    },
    onError: (error) => toast({ title: 'Error saving menu item', description: error.message, variant: 'destructive' }),
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('menu_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-menu-items', selectedMenu?.id] });
      toast({ title: 'Menu item deleted' });
    },
    onError: (error) => toast({ title: 'Error deleting menu item', description: error.message, variant: 'destructive' }),
  });

  const reorderMutation = useMutation({
    mutationFn: async (items: { id: string; sort_order: number }[]) => {
      const updates = items.map(({ id, sort_order }) =>
        supabase.from('menu_items').update({ sort_order }).eq('id', id)
      );
      const results = await Promise.all(updates);
      const error = results.find(r => r.error)?.error;
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-menu-items', selectedMenu?.id] });
    },
    onError: (error) => toast({ title: 'Error reordering', description: error.message, variant: 'destructive' }),
  });

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !menuItems) return;

    const oldIndex = menuItems.findIndex(i => i.id === active.id);
    const newIndex = menuItems.findIndex(i => i.id === over.id);
    const reordered = arrayMove(menuItems, oldIndex, newIndex);

    // Optimistic update
    queryClient.setQueryData(['admin-menu-items', selectedMenu?.id], reordered);

    reorderMutation.mutate(
      reordered.map((item, index) => ({ id: item.id, sort_order: index }))
    );
  };

  const resetMenuForm = () => { setMenuModalOpen(false); setEditingMenu(null); setMenuName(''); setMenuLocation('header'); setMenuActive(true); };
  const resetItemForm = () => { setItemModalOpen(false); setEditingItem(null); setItemTitleEn(''); setItemUrl(''); setItemActive(true); };

  const handleEditMenu = (menu: Menu) => { setEditingMenu(menu); setMenuName(menu.name); setMenuLocation(menu.location); setMenuActive(menu.is_active); setMenuModalOpen(true); };
  const handleEditItem = (item: MenuItem) => { setEditingItem(item); setItemTitleEn(item.title_en); setItemUrl(item.url); setItemActive(item.is_active); setItemModalOpen(true); };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Menus</h1>
            <p className="text-muted-foreground">Manage navigation menus</p>
          </div>
          <Button onClick={() => setMenuModalOpen(true)} className="w-full sm:w-auto">
            <Plus className="mr-2 h-4 w-4" />
            Create Menu
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <MenuIcon className="h-4 w-4" />
                All Menus
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingMenus ? (
                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
              ) : menus?.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No menus created yet</p>
              ) : (
                <div className="space-y-2">
                  {menus?.map((menu) => (
                    <div
                      key={menu.id}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        selectedMenu?.id === menu.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
                      }`}
                      onClick={() => setSelectedMenu(menu)}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">{menu.name}</p>
                          <Badge variant="outline" className="text-xs">{menu.location}</Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); handleEditMenu(menu); }}>
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); if (confirm('Delete this menu?')) deleteMenuMutation.mutate(menu.id); }}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <LinkIcon className="h-4 w-4" />
                  Menu Items
                  {reorderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                </CardTitle>
                {selectedMenu && (
                  <Button size="sm" onClick={() => setItemModalOpen(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Item
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {!selectedMenu ? (
                <p className="text-sm text-muted-foreground text-center py-12">Select a menu to view its items</p>
              ) : loadingItems ? (
                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
              ) : menuItems?.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-12">No items in this menu</p>
              ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis]}>
                  <SortableContext items={menuItems?.map(i => i.id) || []} strategy={verticalListSortingStrategy}>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[40px]"></TableHead>
                          <TableHead>Title</TableHead>
                          <TableHead>URL</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {menuItems?.map((item) => (
                          <SortableRow key={item.id} item={item} onEdit={handleEditItem} onDelete={(id) => deleteItemMutation.mutate(id)} />
                        ))}
                      </TableBody>
                    </Table>
                  </SortableContext>
                </DndContext>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Menu Modal */}
        <Dialog open={menuModalOpen} onOpenChange={resetMenuForm}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editingMenu ? 'Edit Menu' : 'Create Menu'}</DialogTitle></DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Menu Name</Label>
                <Input value={menuName} onChange={(e) => setMenuName(e.target.value)} placeholder="e.g., Main Navigation" />
              </div>
              <div className="space-y-2">
                <Label>Location</Label>
                <Select value={menuLocation} onValueChange={setMenuLocation}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="header">Header</SelectItem>
                    <SelectItem value="footer">Footer</SelectItem>
                    <SelectItem value="mobile">Mobile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={menuActive} onCheckedChange={setMenuActive} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={resetMenuForm}>Cancel</Button>
              <Button onClick={() => saveMenuMutation.mutate({ name: menuName, location: menuLocation, is_active: menuActive })} disabled={saveMenuMutation.isPending}>
                {saveMenuMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingMenu ? 'Update' : 'Create'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Menu Item Modal */}
        <Dialog open={itemModalOpen} onOpenChange={resetItemForm}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editingItem ? 'Edit Menu Item' : 'Add Menu Item'}</DialogTitle></DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Title</Label>
                <Input value={itemTitleEn} onChange={(e) => setItemTitleEn(e.target.value)} placeholder="e.g., Shop" />
              </div>
              <div className="space-y-2">
                <Label>URL</Label>
                <Input value={itemUrl} onChange={(e) => setItemUrl(e.target.value)} placeholder="e.g., /shop" />
              </div>
              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch checked={itemActive} onCheckedChange={setItemActive} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={resetItemForm}>Cancel</Button>
              <Button onClick={() => { if (selectedMenu) saveItemMutation.mutate({ menu_id: selectedMenu.id, title_en: itemTitleEn, url: itemUrl, is_active: itemActive }); }} disabled={saveItemMutation.isPending}>
                {saveItemMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingItem ? 'Update' : 'Add'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
};

export default Menus;
