import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { courierProvider } from '@/lib/couriers';

interface Courier {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
}

/** A courier without an API: just its name, so orders can be assigned to it. */
const CourierForm = ({ open, onClose, courier }: { open: boolean; onClose: () => void; courier: Courier | null }) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    setName(courier?.name ?? '');
    setCode(courier?.code ?? '');
    setIsActive(courier?.is_active ?? true);
  }, [courier, open]);

  const save = useMutation({
    mutationFn: async () => {
      const data = { name: name.trim(), code: code.trim().toLowerCase(), is_active: isActive };
      if (courierProvider(data.code)) throw new Error('এই কুরিয়ার উপরের তালিকায় আছে; সেখান থেকে চালু করুন।');
      if (courier) {
        const { error } = await supabase.from('couriers').update(data).eq('id', courier.id);
        if (error) throw error;
        return;
      }
      const { data: existing } = await supabase.from('couriers').select('id').eq('code', data.code).maybeSingle();
      if (existing) throw new Error('A courier with this code already exists');
      const { error } = await supabase.from('couriers').insert(data);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: courier ? 'Courier updated successfully' : 'Courier added successfully' });
      onClose();
    },
    onError: (e: Error) => toast({ title: 'Error saving courier', description: e.message, variant: 'destructive' }),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{courier ? 'Edit Courier' : 'Add Courier'}</DialogTitle>
          <DialogDescription>API ছাড়া কুরিয়ার</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !code.trim()) {
              toast({ title: 'Please fill in all required fields', variant: 'destructive' });
              return;
            }
            save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="courier-name">Display Name *</Label>
            <Input id="courier-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="courier-code">Code *</Label>
            <Input id="courier-code" value={code} onChange={(e) => setCode(e.target.value.toLowerCase())} />
          </div>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <Label htmlFor="courier-active" className="font-medium">Active</Label>
            <Switch id="courier-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {courier ? 'Update' : 'Add'} Courier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CourierForm;
