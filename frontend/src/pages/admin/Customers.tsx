import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { Search, AlertTriangle, Ban, CheckCircle, Eye, Trash2, Loader2, RotateCcw, Users } from 'lucide-react';
import { toast } from 'sonner';
import CustomerDetails from '@/components/admin/CustomerDetails';
import CustomerCardView from '@/components/admin/CustomerCardView';
import type { Customer } from '@/types/database';
import { useIsMobile } from '@/hooks/use-mobile';

const Customers = () => {
  const isMobile = useIsMobile();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [deleteCustomerId, setDeleteCustomerId] = useState<string | null>(null);
  // ?tab=trash opens the Trash tab (sidebar sub-menu) and follows the tab, so the sidebar shows it.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') === 'trash' ? 'trash' : 'active';
  const [activeTab, setActiveTab] = useState<string>(urlTab);
  useEffect(() => { setActiveTab(urlTab); }, [urlTab]);
  useEffect(() => {
    if (activeTab !== urlTab) setSearchParams(activeTab === 'trash' ? { tab: 'trash' } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);
  const [selectedDeletedIds, setSelectedDeletedIds] = useState<Set<string>>(new Set());
  const [bulkPermanentDeleteOpen, setBulkPermanentDeleteOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['admin-customers', searchTerm],
    queryFn: async () => {
      let query = supabase
        .from('customers')
        .select('*')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false });

      if (searchTerm) {
        query = query.or(`name.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Customer[];
    },
  });

  const { data: deletedCustomers = [], isLoading: isLoadingDeleted } = useQuery({
    queryKey: ['admin-customers-deleted', searchTerm],
    queryFn: async () => {
      let query = supabase
        .from('customers')
        .select('*')
        .eq('is_deleted', true)
        .order('deleted_at', { ascending: false });

      if (searchTerm) {
        query = query.or(`name.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Customer[];
    },
  });

  const toggleBlockMutation = useMutation({
    mutationFn: async ({ customerId, isBlocked, reason }: { customerId: string; isBlocked: boolean; reason?: string }) => {
      const { error } = await supabase
        .from('customers')
        .update({
          is_blocked: isBlocked,
          block_reason: isBlocked ? reason : null,
        })
        .eq('id', customerId);

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      toast.success(variables.isBlocked ? 'Customer blocked' : 'Customer unblocked');
    },
    onError: () => {
      toast.error('Failed to update customer status');
    },
  });

  const deleteCustomerMutation = useMutation({
    mutationFn: async (customerId: string) => {
      // Soft delete related orders first
      const { error: ordersError } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('customer_id', customerId);
      
      if (ordersError) throw ordersError;

      // Soft delete the customer
      const { error } = await supabase
        .from('customers')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', customerId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast.success('কাস্টমার ডিলিট করা হয়েছে');
      setDeleteCustomerId(null);
    },
    onError: (error) => {
      toast.error('ডিলিট করতে সমস্যা হয়েছে: ' + error.message);
    },
  });

  const restoreCustomerMutation = useMutation({
    mutationFn: async (customerId: string) => {
      // Restore the customer
      const { error } = await supabase
        .from('customers')
        .update({ is_deleted: false, deleted_at: null })
        .eq('id', customerId);

      if (error) throw error;

      // Restore related orders
      const { error: ordersError } = await supabase
        .from('orders')
        .update({ is_deleted: false, deleted_at: null })
        .eq('customer_id', customerId);

      if (ordersError) throw ordersError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      queryClient.invalidateQueries({ queryKey: ['admin-customers-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast.success('কাস্টমার রিস্টোর করা হয়েছে');
    },
    onError: (error) => {
      toast.error('রিস্টোর করতে সমস্যা হয়েছে: ' + error.message);
    },
  });

  // Orders are never deleted for good from here (their items hold stock and money records).
  const assertNoOrders = async (customerIds: string[]) => {
    const { data, error } = await supabase.from('orders').select('id').in('customer_id', customerIds).limit(1);
    if (error) throw error;
    if (data?.length) throw new Error('এই কাস্টমারের অর্ডার আছে, তাই স্থায়ীভাবে মোছা যাবে না');
  };

  const [permanentDeleteId, setPermanentDeleteId] = useState<string | null>(null);

  const permanentDeleteMutation = useMutation({
    mutationFn: async (customerId: string) => {
      await assertNoOrders([customerId]);
      // First permanently delete related order items
      const { data: orders } = await supabase
        .from('orders')
        .select('id')
        .eq('customer_id', customerId);

      if (orders && orders.length > 0) {
        const orderIds = orders.map(o => o.id);
        // Delete related sms_logs
        const { error: smsError } = await supabase
          .from('sms_logs')
          .delete()
          .in('order_id', orderIds);
        if (smsError) throw smsError;

        // Delete related webhook_logs
        const { error: webhookError } = await supabase
          .from('webhook_logs')
          .delete()
          .in('order_id', orderIds);
        if (webhookError) throw webhookError;

        // Delete related payments
        const { error: paymentsError } = await supabase
          .from('payments')
          .delete()
          .in('order_id', orderIds);
        if (paymentsError) throw paymentsError;

        const { error: itemsError } = await supabase
          .from('order_items')
          .delete()
          .in('order_id', orderIds);
        if (itemsError) throw itemsError;
      }

      // Delete payments by customer_id (not linked to orders)
      const { error: customerPaymentsError } = await (supabase
        .from('payments') as any)
        .delete()
        .eq('customer_id', customerId);
      if (customerPaymentsError) throw customerPaymentsError;

      // Delete related orders permanently
      const { error: ordersError } = await supabase
        .from('orders')
        .delete()
        .eq('customer_id', customerId);
      if (ordersError) throw ordersError;

      // Delete the customer permanently
      const { error } = await supabase
        .from('customers')
        .delete()
        .eq('id', customerId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast.success('কাস্টমার স্থায়ীভাবে মুছে ফেলা হয়েছে');
      setPermanentDeleteId(null);
    },
    onError: (error) => {
      toast.error('মুছে ফেলতে সমস্যা হয়েছে: ' + error.message);
    },
  });

  const bulkPermanentDeleteMutation = useMutation({
    mutationFn: async (customerIds: string[]) => {
      await assertNoOrders(customerIds);
      if (customerIds.length === 0) return;

      // Fetch every order tied to these customers in ONE call
      const { data: orders, error: fetchErr } = await supabase
        .from('orders')
        .select('id')
        .in('customer_id', customerIds);
      if (fetchErr) throw fetchErr;

      const orderIds = (orders ?? []).map((o) => o.id);

      // Delete child rows for all orders in parallel bulk calls
      if (orderIds.length > 0) {
        const [smsRes, webhookRes, paymentsRes, itemsRes] = await Promise.all([
          supabase.from('sms_logs').delete().in('order_id', orderIds),
          supabase.from('webhook_logs').delete().in('order_id', orderIds),
          supabase.from('payments').delete().in('order_id', orderIds),
          supabase.from('order_items').delete().in('order_id', orderIds),
        ]);
        if (smsRes.error) throw smsRes.error;
        if (webhookRes.error) throw webhookRes.error;
        if (paymentsRes.error) throw paymentsRes.error;
        if (itemsRes.error) throw itemsRes.error;
      }

      // Delete every matching order in one call
      const { error: ordersError } = await supabase
        .from('orders')
        .delete()
        .in('customer_id', customerIds);
      if (ordersError) throw ordersError;

      // Delete the customers themselves in one call
      const { error } = await supabase
        .from('customers')
        .delete()
        .in('id', customerIds);
      if (error) throw error;
    },

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast.success(`${selectedDeletedIds.size}টি কাস্টমার স্থায়ীভাবে মুছে ফেলা হয়েছে`);
      setBulkPermanentDeleteOpen(false);
      setSelectedDeletedIds(new Set());
    },
    onError: (error) => {
      toast.error('মুছে ফেলতে সমস্যা হয়েছে: ' + error.message);
    },
  });

  const toggleDeletedSelection = (customerId: string) => {
    const newSelected = new Set(selectedDeletedIds);
    if (newSelected.has(customerId)) {
      newSelected.delete(customerId);
    } else {
      newSelected.add(customerId);
    }
    setSelectedDeletedIds(newSelected);
  };

  const toggleSelectAllDeleted = () => {
    if (selectedDeletedIds.size === deletedCustomers.length) {
      setSelectedDeletedIds(new Set());
    } else {
      setSelectedDeletedIds(new Set(deletedCustomers.map(c => c.id)));
    }
  };

  const getRiskBadge = (score: number) => {
    if (score >= 70) {
      return <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> High Risk ({score})</Badge>;
    }
    if (score >= 40) {
      return <Badge variant="secondary" className="bg-yellow-500/20 text-yellow-700 dark:text-yellow-400 gap-1">Medium ({score})</Badge>;
    }
    return <Badge variant="secondary" className="bg-green-500/20 text-green-700 dark:text-green-400">Low ({score})</Badge>;
  };

  const handleViewDetails = (customer: Customer) => {
    setSelectedCustomer(customer);
    setDetailsOpen(true);
  };

  const handleToggleBlock = (customer: Customer) => {
    if (customer.is_blocked) {
      toggleBlockMutation.mutate({ customerId: customer.id, isBlocked: false });
    } else {
      const reason = prompt('Enter reason for blocking this customer:');
      if (reason) {
        toggleBlockMutation.mutate({ customerId: customer.id, isBlocked: true, reason });
      }
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="text-muted-foreground">Manage customers, view history and risk scores</p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
            <TabsList>
              <TabsTrigger value="active" className="gap-2">
                <Users className="h-4 w-4" />
                Active ({customers.length})
              </TabsTrigger>
              <TabsTrigger value="trash" className="gap-2">
                <Trash2 className="h-4 w-4" />
                Trash ({deletedCustomers.length})
              </TabsTrigger>
            </TabsList>

            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, phone, or email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <TabsContent value="active" className="mt-4">
            {isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
            ) : customers.length === 0 ? (
              <p className="text-center py-8 text-muted-foreground">No customers found</p>
            ) : isMobile ? (
              <CustomerCardView
                customers={customers}
                onViewDetails={handleViewDetails}
                onToggleBlock={handleToggleBlock}
                onDelete={(id) => setDeleteCustomerId(id)}
                getRiskBadge={getRiskBadge}
              />
            ) : (
            <div className="border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Orders</TableHead>
                    <TableHead>Risk Score</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((customer) => (
                      <TableRow key={customer.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{customer.name}</div>
                            {customer.email && (
                              <div className="text-sm text-muted-foreground">{customer.email}</div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{customer.phone}</TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <div>Total: {customer.total_orders}</div>
                            <div className="text-green-600">Success: {customer.successful_orders}</div>
                            <div className="text-red-600">Cancelled: {customer.cancelled_orders}</div>
                          </div>
                        </TableCell>
                        <TableCell>{getRiskBadge(customer.risk_score)}</TableCell>
                        <TableCell>
                          {customer.is_blocked ? (
                            <Badge variant="destructive" className="gap-1">
                              <Ban className="h-3 w-3" /> Blocked
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="bg-green-500/20 text-green-700 dark:text-green-400 gap-1">
                              <CheckCircle className="h-3 w-3" /> Active
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleViewDetails(customer)}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant={customer.is_blocked ? 'outline' : 'destructive'}
                              size="icon"
                              onClick={() => handleToggleBlock(customer)}
                              title={customer.is_blocked ? 'Unblock' : 'Block'}
                            >
                              <Ban className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => setDeleteCustomerId(customer.id)}
                              title="Delete Customer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            )}
          </TabsContent>

          <TabsContent value="trash" className="mt-4 space-y-4">
            {selectedDeletedIds.size > 0 && (
              <div className="flex items-center gap-4 p-4 bg-muted rounded-lg">
                <span className="text-sm font-medium">{selectedDeletedIds.size}টি সিলেক্টেড</span>
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-2"
                  onClick={() => setBulkPermanentDeleteOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  সবগুলো স্থায়ীভাবে মুছুন
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedDeletedIds(new Set())}
                >
                  বাতিল
                </Button>
              </div>
            )}
            <div className="border rounded-lg overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">
                      <Checkbox
                        checked={deletedCustomers.length > 0 && selectedDeletedIds.size === deletedCustomers.length}
                        onCheckedChange={toggleSelectAllDeleted}
                        aria-label="Select all"
                      />
                    </TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Orders</TableHead>
                    <TableHead>Deleted At</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingDeleted ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8">
                        Loading...
                      </TableCell>
                    </TableRow>
                  ) : deletedCustomers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        Trash is empty
                      </TableCell>
                    </TableRow>
                  ) : (
                    deletedCustomers.map((customer) => (
                      <TableRow key={customer.id} className="opacity-70">
                        <TableCell>
                          <Checkbox
                            checked={selectedDeletedIds.has(customer.id)}
                            onCheckedChange={() => toggleDeletedSelection(customer.id)}
                            aria-label="Select customer"
                          />
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{customer.name}</div>
                            {customer.email && (
                              <div className="text-sm text-muted-foreground">{customer.email}</div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{customer.phone}</TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <div>Total: {customer.total_orders}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {customer.deleted_at ? new Date(customer.deleted_at).toLocaleDateString('bn-BD') : '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => restoreCustomerMutation.mutate(customer.id)}
                              disabled={restoreCustomerMutation.isPending}
                            >
                              <RotateCcw className="h-4 w-4" />
                              Restore
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              className="gap-2"
                              onClick={() => setPermanentDeleteId(customer.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                              স্থায়ী ডিলিট
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Customer Details</DialogTitle>
          </DialogHeader>
          {selectedCustomer && (
            <CustomerDetails
              customer={selectedCustomer}
              onBlock={() => handleToggleBlock(selectedCustomer)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Customer Confirmation Dialog */}
      <AlertDialog open={!!deleteCustomerId} onOpenChange={() => setDeleteCustomerId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>কাস্টমার ডিলিট করুন</AlertDialogTitle>
            <AlertDialogDescription>
              আপনি কি নিশ্চিত যে এই কাস্টমারটি ডিলিট করতে চান? এই কাস্টমারের সব অর্ডারও ডিলিট হয়ে যাবে। আপনি পরে Trash থেকে রিস্টোর করতে পারবেন।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteCustomerId) {
                  deleteCustomerMutation.mutate(deleteCustomerId);
                }
              }}
              disabled={deleteCustomerMutation.isPending}
            >
              {deleteCustomerMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              ডিলিট করুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Confirmation Dialog */}
      <AlertDialog open={!!permanentDeleteId} onOpenChange={() => setPermanentDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">স্থায়ীভাবে মুছে ফেলুন</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>সতর্কতা:</strong> এই কাজটি অপরিবর্তনীয়! কাস্টমার এবং তার সব অর্ডার স্থায়ীভাবে মুছে যাবে এবং আর ফেরত আনা যাবে না।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (permanentDeleteId) {
                  permanentDeleteMutation.mutate(permanentDeleteId);
                }
              }}
              disabled={permanentDeleteMutation.isPending}
            >
              {permanentDeleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              স্থায়ীভাবে মুছুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Permanent Delete Confirmation Dialog */}
      <AlertDialog open={bulkPermanentDeleteOpen} onOpenChange={setBulkPermanentDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">বাল্ক স্থায়ীভাবে মুছে ফেলুন</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>সতর্কতা:</strong> এই কাজটি অপরিবর্তনীয়! {selectedDeletedIds.size}টি কাস্টমার এবং তাদের সব অর্ডার স্থায়ীভাবে মুছে যাবে এবং আর ফেরত আনা যাবে না।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => bulkPermanentDeleteMutation.mutate(Array.from(selectedDeletedIds))}
              disabled={bulkPermanentDeleteMutation.isPending}
            >
              {bulkPermanentDeleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {selectedDeletedIds.size}টি স্থায়ীভাবে মুছুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
};

export default Customers;
