import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import CourierForm from '@/components/admin/CourierForm';
import CourierCard, { type CourierRow } from '@/components/admin/settings/CourierCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { useToast } from '@/hooks/use-toast';
import { COURIER_PROVIDERS, courierProvider } from '@/lib/couriers';

const CouriersSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CourierRow | null>(null);
  const [deleting, setDeleting] = useState<CourierRow | null>(null);

  const { data: couriers, isLoading } = useQuery({
    queryKey: ['admin-couriers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('couriers').select('*').order('name', { ascending: true });
      if (error) throw error;
      return data as unknown as CourierRow[];
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { count } = await supabase.from('orders').select('*', { count: 'exact', head: true }).eq('courier_id', id);
      if (count && count > 0) throw new Error(`Cannot delete: ${count} orders are using this courier`);
      const { error } = await supabase.from('couriers').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: 'Courier deleted successfully' });
      setDeleting(null);
    },
    onError: (e: Error) => toast({ title: 'Error deleting courier', description: e.message, variant: 'destructive' }),
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const others = (couriers ?? []).filter((c) => !courierProvider(c.code));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Courier Services</CardTitle>
          <CardDescription>
            যে কুরিয়ার ব্যবহার করবেন সেটা চালু করুন, API তথ্য বসিয়ে Save দিন। বাকিগুলো বন্ধ রাখুন।
          </CardDescription>
        </CardHeader>
      </Card>

      {COURIER_PROVIDERS.map((provider) => (
        <CourierCard key={provider.code} provider={provider} row={couriers?.find((c) => c.code.toLowerCase() === provider.code)} />
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">অন্য কুরিয়ার (API ছাড়া)</CardTitle>
          <CardDescription>যে কুরিয়ারের API নেই, সেটার নাম এখানে রাখতে পারেন।</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {others.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
              <span className="text-sm">
                {c.name}
                {!c.is_active && <span className="text-muted-foreground"> (বন্ধ)</span>}
              </span>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label={`${c.name} সম্পাদনা`} onClick={() => { setEditing(c); setFormOpen(true); }}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`${c.name} মুছুন`} onClick={() => setDeleting(c)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => { setEditing(null); setFormOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" /> যোগ করুন
          </Button>
        </CardContent>
      </Card>

      <CourierForm open={formOpen} onClose={() => { setFormOpen(false); setEditing(null); }} courier={editing} />

      <AlertDialog open={!!deleting} onOpenChange={() => setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Courier</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deleting?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default CouriersSettings;
