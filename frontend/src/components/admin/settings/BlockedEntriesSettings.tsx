import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { format } from '@/lib/bdDate';
import { Ban, Loader2, Plus, Trash2, Smartphone, Phone, Globe, Shield } from 'lucide-react';

type FilterType = 'all' | 'device' | 'phone' | 'ip';

const typeIcons: Record<string, React.ReactNode> = {
  device: <Smartphone className="h-4 w-4" />,
  phone: <Phone className="h-4 w-4" />,
  ip: <Globe className="h-4 w-4" />,
};

const typeBadgeColors: Record<string, string> = {
  device: 'bg-purple-100 text-purple-800',
  phone: 'bg-blue-100 text-blue-800',
  ip: 'bg-orange-100 text-orange-800',
};

const BlockedEntriesSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterType>('all');
  const [newType, setNewType] = useState<string>('device');
  const [newValue, setNewValue] = useState('');
  const [newReason, setNewReason] = useState('');

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ['blocked-entries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('blocked_entries')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const addMutation = useMutation({
    mutationFn: async ({ type, value, reason }: { type: string; value: string; reason: string }) => {
      const { error } = await supabase
        .from('blocked_entries')
        .insert([{ type, value, reason: reason || null }]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-entries'] });
      setNewValue('');
      setNewReason('');
      toast({ title: 'Entry blocked successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const unblockMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('blocked_entries')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-entries'] });
      toast({ title: 'Entry unblocked successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const filtered = filter === 'all' ? entries : entries.filter(e => e.type === filter);

  const counts = {
    all: entries.length,
    device: entries.filter(e => e.type === 'device').length,
    phone: entries.filter(e => e.type === 'phone').length,
    ip: entries.filter(e => e.type === 'ip').length,
  };

  return (
    <div className="space-y-6">
      {/* Add New Block */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            Add New Block
          </CardTitle>
          <CardDescription>Manually block a device, phone number, or IP address</CardDescription>
          <p className="font-bangla text-xs text-muted-foreground" data-block-rule>শুধু ফোন নম্বর ব্লক করলে অর্ডার আটকায়। ডিভাইস বা IP ব্লক অর্ডার আটকায় না, শুধু অর্ডারটাকে "সন্দেহজনক" চিহ্ন দেয় (মোবাইল অপারেটরের একটা IP অনেক কাস্টমার একসাথে ব্যবহার করে)।</p>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={newType} onValueChange={setNewType}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="device">Device</SelectItem>
                <SelectItem value="phone">Phone</SelectItem>
                <SelectItem value="ip">IP Address</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder={newType === 'phone' ? '01XXXXXXXXX' : newType === 'ip' ? '192.168.1.1' : 'Device ID'}
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              className="flex-1"
            />
            <Input
              placeholder="Reason (optional)"
              value={newReason}
              onChange={(e) => setNewReason(e.target.value)}
              className="flex-1"
            />
            <Button
              onClick={() => addMutation.mutate({ type: newType, value: newValue.trim(), reason: newReason.trim() })}
              disabled={!newValue.trim() || addMutation.isPending}
            >
              {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Ban className="h-4 w-4 mr-1" />}
              Block
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Blocked Entries List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Blocked Entries
          </CardTitle>
          <CardDescription>
            Manage all blocked devices, phone numbers, and IP addresses
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filter Tabs */}
          <div className="flex gap-2 flex-wrap">
            {(['all', 'device', 'phone', 'ip'] as FilterType[]).map((type) => (
              <Button
                key={type}
                variant={filter === type ? 'default' : 'outline'}
                size="sm"
                onClick={() => setFilter(type)}
              >
                {type === 'all' ? 'All' : type.charAt(0).toUpperCase() + type.slice(1)}
                <span className="ml-2 inline-flex items-center rounded-full border border-transparent bg-secondary text-secondary-foreground h-5 px-1.5 text-xs font-semibold">
                  {counts[type]}
                </span>
              </Button>
            ))}
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No blocked entries found
            </div>
          ) : (
            <div className="border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead className="hidden sm:table-cell">Reason</TableHead>
                    <TableHead>Blocked At</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <Badge variant="secondary" className={`gap-1 ${typeBadgeColors[entry.type] || ''}`}>
                          {typeIcons[entry.type]}
                          {entry.type}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-sm">{entry.value}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate hidden sm:table-cell">
                        {entry.reason || '—'}
                      </TableCell>
                      <TableCell className="text-sm">
                        {format(new Date(entry.created_at), 'dd MMM yyyy, HH:mm')}
                      </TableCell>
                      <TableCell className="text-right">
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                              <Trash2 className="h-4 w-4 mr-1" />
                              Unblock
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Unblock this entry?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove the block on <strong>{entry.value}</strong> ({entry.type}). 
                                The entry will be able to place orders again.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => unblockMutation.mutate(entry.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Unblock
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default BlockedEntriesSettings;
