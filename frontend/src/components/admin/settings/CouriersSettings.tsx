import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Plus, Pencil, Trash2, Truck, Loader2, Eye, EyeOff, Copy, CheckCircle2, Webhook } from 'lucide-react';
import CourierForm from '@/components/admin/CourierForm';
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
import { BACKEND_PUBLIC_KEY, BACKEND_URL } from '@/integrations/supabase/backend';

interface Courier {
  id: string;
  name: string;
  code: string;
  api_key: string | null;
  api_secret: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const COURIER_LOGOS: Record<string, { color: string; description: string }> = {
  pathao: { color: 'bg-red-500', description: 'Fast delivery within Dhaka' },
  steadfast: { color: 'bg-blue-600', description: 'Nationwide coverage' },
  redx: { color: 'bg-orange-500', description: 'Reliable delivery service' },
};

const COURIER_GUIDES: Record<string, string> = {
  steadfast: 'Go to Steadfast Dashboard → Settings → Webhook → Paste Callback URL and Auth Token',
  pathao: 'Go to Pathao Merchant Panel → Settings → Webhook → Paste Callback URL',
  redx: 'Go to RedX Merchant Dashboard → API Settings → Webhook URL → Paste Callback URL',
};

const WEBHOOK_URL = `${BACKEND_URL}/functions/v1/courier-webhook`;
// Only used by the reachability ping. It is NOT the webhook token: courier-webhook accepts a
// Steadfast call only when its Bearer token equals that courier's saved API Secret.
const AUTH_TOKEN = BACKEND_PUBLIC_KEY;
/** The Callback URL names the courier so the webhook never has to guess it from the payload. */
const courierWebhookUrl = (code: string) => `${WEBHOOK_URL}/${code.toLowerCase()}`;

const CouriersSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCourier, setEditingCourier] = useState<Courier | null>(null);
  const [deletingCourier, setDeletingCourier] = useState<Courier | null>(null);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});

  const { data: couriers, isLoading } = useQuery({
    queryKey: ['admin-couriers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('couriers')
        .select('*')
        .order('name', { ascending: true });

      if (error) throw error;
      return data as Courier[];
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from('couriers')
        .update({ is_active })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: 'Courier status updated' });
    },
    onError: (error) => {
      toast({ title: 'Error updating courier', description: error.message, variant: 'destructive' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      // Check if courier has orders
      const { count } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('courier_id', id);

      if (count && count > 0) {
        throw new Error(`Cannot delete: ${count} orders are using this courier`);
      }

      const { error } = await supabase.from('couriers').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: 'Courier deleted successfully' });
      setDeletingCourier(null);
    },
    onError: (error) => {
      toast({ title: 'Error deleting courier', description: error.message, variant: 'destructive' });
    },
  });

  const handleEdit = (courier: Courier) => {
    setEditingCourier(courier);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingCourier(null);
  };

  const toggleSecretVisibility = (courierId: string) => {
    setShowSecrets((prev) => ({ ...prev, [courierId]: !prev[courierId] }));
  };

  const maskSecret = (secret: string | null) => {
    if (!secret) return 'Not configured';
    return '•'.repeat(Math.min(secret.length, 20));
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: `${label} copied to clipboard` });
  };

  const [testing, setTesting] = useState<string | null>(null);
  const testConnection = async (courierCode: string) => {
    setTesting(courierCode);
    try {
      const res = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${AUTH_TOKEN}`,
        },
        body: JSON.stringify({ test: true, courier: courierCode }),
      });
      if (res.ok) {
        toast({ title: 'Connection successful!', description: 'Webhook endpoint is reachable.' });
      } else {
        toast({ title: 'Connection failed', description: `Status: ${res.status}`, variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Connection failed', description: err.message, variant: 'destructive' });
    } finally {
      setTesting(null);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5" />
              Courier Services
            </CardTitle>
            <CardDescription>
              Manage courier integrations for order delivery
            </CardDescription>
          </div>
          <Button onClick={() => setIsFormOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Add Courier
          </Button>
        </CardHeader>
        <CardContent>
          {couriers && couriers.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {couriers.map((courier) => {
                const config = COURIER_LOGOS[courier.code.toLowerCase()] || {
                  color: 'bg-gray-500',
                  description: 'Courier service',
                };
                const isSecretVisible = showSecrets[courier.id];

                return (
                  <Card key={courier.id} className="relative">
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-lg ${config.color} text-white`}
                          >
                            <Truck className="h-5 w-5" />
                          </div>
                          <div>
                            <CardTitle className="text-base">{courier.name}</CardTitle>
                            <Badge variant="outline" className="mt-1">
                              {courier.code.toUpperCase()}
                            </Badge>
                          </div>
                        </div>
                        <Switch
                          checked={courier.is_active}
                          onCheckedChange={(checked) =>
                            toggleActiveMutation.mutate({ id: courier.id, is_active: checked })
                          }
                        />
                      </div>
                      <CardDescription className="mt-2">{config.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-0">
                      <div className="space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">API Key:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs">
                              {isSecretVisible ? courier.api_key || 'Not configured' : maskSecret(courier.api_key)}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => toggleSecretVisibility(courier.id)}
                            >
                              {isSecretVisible ? (
                                <EyeOff className="h-3 w-3" />
                              ) : (
                                <Eye className="h-3 w-3" />
                              )}
                            </Button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">API Secret:</span>
                          <span className="font-mono text-xs">
                            {isSecretVisible ? courier.api_secret || 'Not configured' : maskSecret(courier.api_secret)}
                          </span>
                        </div>
                      </div>

                      {/* Webhook Setup Guide */}
                      <div className="border-t pt-3 space-y-2">
                        <p className="text-xs font-semibold flex items-center gap-1">
                          <Webhook className="h-3 w-3" />
                          Webhook Setup
                        </p>

                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Callback URL</Label>
                          <div className="flex items-center gap-1">
                            <Input readOnly value={courierWebhookUrl(courier.code)} className="text-xs h-7 rounded-md font-mono" />
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7 shrink-0"
                              onClick={() => copyToClipboard(courierWebhookUrl(courier.code), 'Callback URL')}
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>

                        {courier.code.toLowerCase() === 'steadfast' && (
                        <div className="space-y-1">
                          {/* courier-webhook accepts Steadfast only with Bearer = this courier's API Secret.
                              The public site key shown here before was always rejected (Invalid signature). */}
                          <Label className="text-xs text-muted-foreground">Auth Token (Bearer) — same as this courier's API Secret</Label>
                          <div className="flex items-center gap-1">
                            <Input
                              readOnly
                              value={courier.api_secret || 'Not configured'}
                              type={isSecretVisible ? 'text' : 'password'}
                              className="text-xs h-7 rounded-md font-mono"
                            />
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7 shrink-0"
                              disabled={!courier.api_secret}
                              onClick={() => courier.api_secret && copyToClipboard(courier.api_secret, 'Auth Token')}
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                        )}

                        <p className="text-xs text-muted-foreground italic">
                          {COURIER_GUIDES[courier.code.toLowerCase()] || 'Paste these in your courier dashboard webhook settings'}
                        </p>

                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full h-7 text-xs"
                          disabled={testing === courier.code}
                          onClick={() => testConnection(courier.code)}
                        >
                          {testing === courier.code ? (
                            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                          )}
                          Test Connection
                        </Button>
                      </div>

                      <div className="flex items-center justify-between border-t pt-4">
                        <Badge variant={courier.is_active ? 'default' : 'secondary'}>
                          {courier.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                        <div className="flex gap-2">
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(courier)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeletingCourier(courier)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Truck className="h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">No Couriers Configured</h3>
              <p className="mt-2 text-muted-foreground">
                Add your first courier to start managing deliveries
              </p>
              <Button className="mt-4" onClick={() => setIsFormOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Add Courier
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <CourierForm
        open={isFormOpen}
        onClose={handleCloseForm}
        courier={editingCourier}
      />

      <AlertDialog open={!!deletingCourier} onOpenChange={() => setDeletingCourier(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Courier</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deletingCourier?.name}"? This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingCourier && deleteMutation.mutate(deletingCourier.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default CouriersSettings;
