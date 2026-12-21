import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, Plus, Trash2, BellRing } from 'lucide-react';
import { Json } from '@/integrations/supabase/types';

interface AdminNotificationConfig {
  is_enabled: boolean;
  phones: string[];
}

const AdminNotificationSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ['admin-notification-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'admin_notification_config')
        .maybeSingle();
      if (error) throw error;
      return (data?.value ?? null) as unknown as AdminNotificationConfig | null;
    },
  });

  const [enabled, setEnabled] = useState(false);
  const [phones, setPhones] = useState<string[]>(['']);

  useEffect(() => {
    if (config) {
      setEnabled(config.is_enabled ?? false);
      setPhones(config.phones?.length ? config.phones : ['']);
    }
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: async (cfg: AdminNotificationConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'admin_notification_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: cfg as unknown as Json })
          .eq('key', 'admin_notification_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'admin_notification_config', value: cfg as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-notification-config'] });
      toast({ title: 'Admin notification settings saved' });
    },
    onError: (error) => {
      toast({ title: 'Error saving settings', description: error.message, variant: 'destructive' });
    },
  });

  const handleSave = () => {
    const validPhones = phones.filter((p) => p.trim().length > 0);
    saveMutation.mutate({ is_enabled: enabled, phones: validPhones });
  };

  const addPhone = () => setPhones([...phones, '']);
  const removePhone = (index: number) => setPhones(phones.filter((_, i) => i !== index));
  const updatePhone = (index: number, value: string) => {
    const updated = [...phones];
    updated[index] = value;
    setPhones(updated);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="h-5 w-5" />
          Admin Order Notifications
        </CardTitle>
        <CardDescription>
          Get SMS notifications when new orders are placed
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label className="text-base">Enable Admin Notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Send SMS to admin/team when a new order is placed
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <div className="space-y-3">
              <Label>Notification Phone Numbers</Label>
              <p className="text-sm text-muted-foreground">
                Add phone numbers that should receive new order alerts
              </p>
              {phones.map((phone, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    value={phone}
                    onChange={(e) => updatePhone(index, e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="max-w-xs"
                  />
                  {phones.length > 1 && (
                    <Button variant="ghost" size="icon" onClick={() => removePhone(index)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={addPhone}>
                <Plus className="mr-2 h-4 w-4" />
                Add Phone Number
              </Button>
            </div>

            <div className="rounded-lg bg-muted p-4 text-sm">
              <p className="font-medium mb-1">SMS Template:</p>
              <p className="text-muted-foreground">
                "New order! #ORDER_NUMBER - CUSTOMER_NAME - BDT TOTAL - ADDRESS chinastorebdb.com" (address, then name, are left out if needed to stay in one SMS)
              </p>
            </div>

            <Button onClick={handleSave} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save Settings
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default AdminNotificationSettings;
