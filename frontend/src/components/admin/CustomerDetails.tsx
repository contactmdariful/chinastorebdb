import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { format } from '@/lib/bdDate';
import { AlertTriangle, Ban, CheckCircle, MapPin, Phone, Mail, Globe, Eye, Truck, Pencil, Save, X, StickyNote, Loader2, Smartphone, Unlock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAdvancePaymentConfig } from '@/hooks/useSettings';
import type { Customer, Order } from '@/types/database';
import OrderDetails from './OrderDetails';

interface CustomerDetailsProps {
  customer: Customer;
  onBlock: () => void;
}

const CustomerDetails = ({ customer, onBlock }: CustomerDetailsProps) => {
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState(customer.notes || '');
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [refreshingRating, setRefreshingRating] = useState(false);
  const { data: advancePaymentConfig } = useAdvancePaymentConfig();
  const threshold = advancePaymentConfig?.threshold_percentage || 60;
  const advancePaymentEnabled = advancePaymentConfig?.is_enabled ?? false;

  const { data: fraudData } = useQuery({
    queryKey: ['fraud-cache-rating', customer.phone],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fraud_check_cache')
        .select('phone, rating, total_deliveries, successful_deliveries, failed_deliveries')
        .eq('phone', customer.phone)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const refreshRating = async () => {
    setRefreshingRating(true);
    try {
      const { data, error } = await supabase.functions.invoke('check-courier-history', {
        body: { phone: customer.phone },
      });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['fraud-cache-rating', customer.phone] });
      queryClient.invalidateQueries({ queryKey: ['fraud-cache-ratings'] });
      toast({ title: 'রেটিং আপডেট হয়েছে', description: `${data?.rating ?? 'N/A'}%` });
    } catch {
      toast({ title: 'রেটিং আপডেট ব্যর্থ', variant: 'destructive' });
    } finally {
      setRefreshingRating(false);
    }
  };

  const { data: orders = [], isLoading: ordersLoading } = useQuery({
    queryKey: ['customer-orders', customer.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('customer_id', customer.id)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as Order[];
    },
  });

  // Get unique device_ids from customer's orders
  const deviceIds = [...new Set(
    orders
      .map((o: any) => o.device_id)
      .filter(Boolean)
  )];

  // Check which device_ids are already blocked
  const { data: blockedDevices = [], refetch: refetchBlocked } = useQuery({
    queryKey: ['blocked-devices', deviceIds],
    queryFn: async () => {
      if (deviceIds.length === 0) return [];
      const { data, error } = await supabase
        .from('blocked_entries')
        .select('*')
        .eq('type', 'device')
        .in('value', deviceIds);
      if (error) throw error;
      return data;
    },
    enabled: deviceIds.length > 0,
  });

  const isDeviceBlocked = (deviceId: string) => blockedDevices.some(b => b.value === deviceId);

  const handleBlockDevice = async (deviceId: string) => {
    try {
      const { error } = await supabase
        .from('blocked_entries')
        .insert([{ type: 'device', value: deviceId, reason: `Blocked via customer ${customer.name} (${customer.phone})` }]);
      if (error) throw error;
      refetchBlocked();
      queryClient.invalidateQueries({ queryKey: ['blocked-entries'] });
      toast({ title: 'Device blocked', description: 'This device has been blocked from placing orders.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const handleUnblockDevice = async (deviceId: string) => {
    try {
      const entry = blockedDevices.find(b => b.value === deviceId);
      if (!entry) return;
      const { error } = await supabase
        .from('blocked_entries')
        .delete()
        .eq('id', entry.id);
      if (error) throw error;
      refetchBlocked();
      queryClient.invalidateQueries({ queryKey: ['blocked-entries'] });
      toast({ title: 'Device unblocked', description: 'This device can now place orders again.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const updateNotesMutation = useMutation({
    mutationFn: async (notes: string) => {
      const { error } = await supabase
        .from('customers')
        .update({ notes: notes.trim() || null })
        .eq('id', customer.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      setIsEditingNotes(false);
      toast({ title: 'Notes updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating notes', description: error.message, variant: 'destructive' });
    },
  });

  const getRiskBadge = (score: number) => {
    if (score >= 70) {
      return <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> High Risk ({score})</Badge>;
    }
    if (score >= 40) {
      return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 gap-1">Medium ({score})</Badge>;
    }
    return <Badge variant="secondary" className="bg-green-100 text-green-800">Low ({score})</Badge>;
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800',
      confirmed: 'bg-blue-100 text-blue-800',
      shipped: 'bg-purple-100 text-purple-800',
      delivered: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      returned: 'bg-gray-100 text-gray-800',
      partial_delivered: 'bg-amber-100 text-amber-800',
    };
    return <Badge variant="secondary" className={variants[status] || ''}>{status}</Badge>;
  };

  const cancellationRate = customer.total_orders > 0
    ? Math.round((customer.cancelled_orders / customer.total_orders) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Customer Info */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold">{customer.name}</h3>
            <div className="flex items-center gap-2 mt-1">
              {customer.is_blocked ? (
                <Badge variant="destructive" className="gap-1">
                  <Ban className="h-3 w-3" /> Blocked
                </Badge>
              ) : (
                <Badge variant="secondary" className="bg-green-100 text-green-800 gap-1">
                  <CheckCircle className="h-3 w-3" /> Active
                </Badge>
              )}
              {getRiskBadge(customer.risk_score)}
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span>{customer.phone}</span>
              {(() => {
                const isNew = !fraudData || fraudData.total_deliveries === 0;
                if (isNew) {
                  return (
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge variant="outline" className="text-[10px] px-1 py-0 bg-gray-100 text-gray-600 cursor-pointer hover:bg-gray-200 transition-colors" onClick={() => refreshRating()}>
                            {refreshingRating ? <Loader2 className="h-3 w-3 animate-spin" /> : 'New'}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent><p>ক্লিক করে লাইভ রেটিং চেক করুন</p></TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  );
                }
                const r = fraudData.rating;
                const colorClass = r >= threshold ? 'bg-green-100 text-green-800' : r >= threshold * 0.7 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800';
                return (
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Badge variant="outline" className={cn("text-[10px] px-1 py-0 cursor-pointer hover:opacity-80 transition-opacity", colorClass)} onClick={() => refreshRating()}>
                          {refreshingRating ? <Loader2 className="h-3 w-3 animate-spin" /> : `${r}%`}
                        </Badge>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="text-xs space-y-1">
                          <p>মোট: {fraudData.total_deliveries}টি</p>
                          <p>সফল: {fraudData.successful_deliveries}টি</p>
                          <p>ব্যর্থ: {fraudData.failed_deliveries}টি</p>
                          <p className="text-muted-foreground pt-1">ক্লিক করে রিফ্রেশ করুন</p>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                );
              })()}
              {/* Advance Payment Status Indicator */}
              {advancePaymentEnabled && fraudData && fraudData.total_deliveries > 0 && (
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      {fraudData.rating < threshold ? (
                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0 gap-0.5">
                          <ShieldAlert className="h-2.5 w-2.5" /> অ্যাডভান্স পেমেন্ট
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-0.5 bg-green-100 text-green-800">
                          <ShieldCheck className="h-2.5 w-2.5" /> সাধারণ অর্ডার
                        </Badge>
                      )}
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-xs">রেটিং {fraudData.rating}% | থ্রেশহোল্ড {threshold}%</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            {customer.email && (
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span>{customer.email}</span>
              </div>
            )}
            {customer.address && (
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                <span>
                  {customer.address}
                  {customer.area && `, ${customer.area}`}
                  {customer.city && `, ${customer.city}`}
                </span>
              </div>
            )}
            {customer.ip_address && (
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">{customer.ip_address}</span>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-muted rounded-lg text-center">
              <div className="text-2xl font-bold">{customer.total_orders}</div>
              <div className="text-sm text-muted-foreground">Total Orders</div>
            </div>
            <div className="p-4 bg-green-50 rounded-lg text-center">
              <div className="text-2xl font-bold text-green-600">{customer.successful_orders}</div>
              <div className="text-sm text-muted-foreground">Successful</div>
            </div>
            <div className="p-4 bg-red-50 rounded-lg text-center">
              <div className="text-2xl font-bold text-red-600">{customer.cancelled_orders}</div>
              <div className="text-sm text-muted-foreground">Cancelled</div>
            </div>
            <div className="p-4 bg-muted rounded-lg text-center">
              <div className="text-2xl font-bold">{cancellationRate}%</div>
              <div className="text-sm text-muted-foreground">Cancel Rate</div>
            </div>
          </div>

          {customer.is_blocked && customer.block_reason && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="text-sm font-medium text-red-800">Block Reason:</div>
              <div className="text-sm text-red-700">{customer.block_reason}</div>
            </div>
          )}

          <Button
            variant={customer.is_blocked ? 'outline' : 'destructive'}
            className="w-full"
            onClick={onBlock}
          >
            {customer.is_blocked ? 'Unblock Customer' : 'Block Customer'}
          </Button>

          {/* Device Block Section */}
          {deviceIds.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Smartphone className="h-4 w-4" />
                <span>Devices ({deviceIds.length})</span>
              </div>
              {deviceIds.map((deviceId: string) => {
                const blocked = isDeviceBlocked(deviceId);
                return (
                  <div key={deviceId} className="flex items-center gap-2 text-xs">
                    <span className="font-mono truncate flex-1" title={deviceId}>
                      {deviceId.substring(0, 12)}...
                    </span>
                    {blocked ? (
                      <Badge variant="destructive" className="text-[10px] px-1.5 py-0 mr-1">Blocked</Badge>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      className={`h-6 px-2 text-xs ${blocked ? 'text-green-600 hover:text-green-700' : 'text-destructive hover:text-destructive'}`}
                      onClick={() => blocked ? handleUnblockDevice(deviceId) : handleBlockDevice(deviceId)}
                    >
                      {blocked ? <Unlock className="h-3 w-3 mr-1" /> : <Ban className="h-3 w-3 mr-1" />}
                      {blocked ? 'Unblock' : 'Block'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Customer Notes Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Notes</span>
          </div>
          {!isEditingNotes && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setNotesValue(customer.notes || '');
                setIsEditingNotes(true);
              }}
            >
              <Pencil className="h-4 w-4 mr-1" />
              {customer.notes ? 'Edit' : 'Add Notes'}
            </Button>
          )}
        </div>
        
        {isEditingNotes ? (
          <div className="space-y-2">
            <Textarea
              value={notesValue}
              onChange={(e) => setNotesValue(e.target.value)}
              placeholder="Add notes about this customer..."
              className="min-h-[100px]"
            />
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsEditingNotes(false);
                  setNotesValue(customer.notes || '');
                }}
                disabled={updateNotesMutation.isPending}
              >
                <X className="h-4 w-4 mr-1" />
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => updateNotesMutation.mutate(notesValue)}
                disabled={updateNotesMutation.isPending}
              >
                <Save className="h-4 w-4 mr-1" />
                {updateNotesMutation.isPending ? 'Saving...' : 'Save Notes'}
              </Button>
            </div>
          </div>
        ) : customer.notes ? (
          <div className="p-3 bg-muted rounded-lg">
            <div className="text-sm text-muted-foreground whitespace-pre-wrap">{customer.notes}</div>
          </div>
        ) : (
          <div className="p-3 bg-muted/50 rounded-lg text-center">
            <p className="text-sm text-muted-foreground">No notes added yet</p>
          </div>
        )}
      </div>

      <Separator />

      {/* Order History */}
      <div>
        <h4 className="font-semibold mb-4">Order History</h4>
        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order #</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordersLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-4">
                    Loading orders...
                  </TableCell>
                </TableRow>
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-4 text-muted-foreground">
                    No orders found
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((order) => (
                  <TableRow key={order.id} className="cursor-pointer hover:bg-muted/50">
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {order.order_number}
                        {order.consignment_id && (
                          <Truck className="h-3 w-3 text-purple-500" />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{format(new Date(order.created_at), 'dd MMM yyyy')}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={order.payment_status === 'paid' ? 'bg-green-100 text-green-800' : ''}>
                        {order.payment_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium">৳{order.total}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSelectedOrder(order)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Order Total Summary */}
        {orders.length > 0 && (
          <div className="mt-4 p-4 bg-muted rounded-lg">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">
                Total from {orders.length} order{orders.length > 1 ? 's' : ''}
              </span>
              <span className="font-bold text-lg">
                ৳{orders.reduce((sum, order) => sum + Number(order.total), 0).toLocaleString()}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Order Details Dialog */}
      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden w-[95vw] grid-cols-[minmax(0,1fr)] [&>*]:min-w-0">
          <DialogHeader>
            <DialogTitle>Order Details - {selectedOrder?.order_number}</DialogTitle>
          </DialogHeader>
          {selectedOrder && <OrderDetails order={selectedOrder} />}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CustomerDetails;
