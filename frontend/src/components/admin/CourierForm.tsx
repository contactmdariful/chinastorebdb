import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Eye, EyeOff } from 'lucide-react';
import { COURIER_PROVIDERS, courierProvider, newWebhookToken, testCourierConnection, type CourierOption } from '@/lib/couriers';

interface Courier {
  id: string;
  name: string;
  code: string;
  api_key: string | null;
  api_secret: string | null;
  is_active: boolean;
  settings?: Record<string, string> | null;
  webhook_token?: string | null;
  created_at: string;
  updated_at: string;
}

interface CourierFormProps {
  open: boolean;
  onClose: () => void;
  courier: Courier | null;
}

const COURIER_PRESETS = [...COURIER_PROVIDERS.map((p) => ({ code: p.code, name: p.name })), { code: 'custom', name: 'Custom' }];

const CourierForm = ({ open, onClose, courier }: CourierFormProps) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [stores, setStores] = useState<CourierOption[]>([]);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const provider = courierProvider(code);
  const setSetting = (key: string, value: string) => setSettings((s) => ({ ...s, [key]: value }));

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const found = await testCourierConnection({ courier_code: code, api_key: apiKey.trim(), api_secret: apiSecret.trim(), settings });
      setStores(found);
      if (found.length === 1) setSettings((s) => ({ ...s, store_id: found[0].id, store_label: found[0].name }));
      setTestResult({ ok: true, text: provider?.hasStore ? `সংযোগ ঠিক আছে — ${found.length}টি store পাওয়া গেছে` : 'সংযোগ ঠিক আছে' });
    } catch (e) {
      setTestResult({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  useEffect(() => {
    if (courier) {
      setName(courier.name);
      setCode(courier.code);
      setApiKey(courier.api_key || '');
      setApiSecret(courier.api_secret || '');
      setIsActive(courier.is_active);
      
      const preset = COURIER_PRESETS.find(p => p.code === courier.code.toLowerCase());
      setSelectedPreset(preset ? preset.code : 'custom');
    } else {
      setName('');
      setCode('');
      setApiKey('');
      setApiSecret('');
      setIsActive(true);
      setSelectedPreset('');
    }
    setShowApiKey(false);
    setShowApiSecret(false);
    setSettings({ ...(courier?.settings ?? {}) });
    setStores([]);
    setTestResult(null);
  }, [courier, open]);

  const handlePresetChange = (presetCode: string) => {
    setSelectedPreset(presetCode);
    setSettings({});
    setStores([]);
    setTestResult(null);
    if (presetCode !== 'custom') {
      const preset = COURIER_PRESETS.find(p => p.code === presetCode);
      if (preset) {
        setName(preset.name);
        setCode(preset.code);
      }
    } else {
      if (!courier) {
        setName('');
        setCode('');
      }
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const courierData = {
        name,
        code: code.toLowerCase(),
        api_key: apiKey.trim() || null,
        api_secret: apiSecret.trim() || null,
        is_active: isActive,
        settings: Object.keys(settings).length ? settings : null,
        webhook_token: courier?.webhook_token || newWebhookToken(),
      };

      if (courier) {
        const { error } = await supabase
          .from('couriers')
          .update(courierData)
          .eq('id', courier.id);
        if (error) throw error;
      } else {
        // Check for duplicate code
        const { data: existing } = await supabase
          .from('couriers')
          .select('id')
          .eq('code', code.toLowerCase())
          .maybeSingle();

        if (existing) {
          throw new Error('A courier with this code already exists');
        }

        const { error } = await supabase.from('couriers').insert(courierData);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      toast({ title: courier ? 'Courier updated successfully' : 'Courier added successfully' });
      onClose();
    },
    onError: (error) => {
      toast({ title: 'Error saving courier', description: error.message, variant: 'destructive' });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      toast({ title: 'Please fill in all required fields', variant: 'destructive' });
      return;
    }
    saveMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{courier ? 'Edit Courier' : 'Add Courier'}</DialogTitle>
          <DialogDescription>
            Configure courier integration for order delivery
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!courier && (
            <div className="space-y-2">
              <Label htmlFor="preset">Courier Service</Label>
              <Select value={selectedPreset} onValueChange={handlePresetChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a courier service" />
                </SelectTrigger>
                <SelectContent>
                  {COURIER_PRESETS.map((preset) => (
                    <SelectItem key={preset.code} value={preset.code}>
                      {preset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Display Name *</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Pathao"
                disabled={selectedPreset !== 'custom' && !courier}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code">Code *</Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toLowerCase())}
                placeholder="pathao"
                disabled={selectedPreset !== 'custom' && !courier}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="api-key">{provider?.keyLabel ?? 'API Key'}</Label>
            <div className="relative">
              <Input
                id="api-key"
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={provider?.keyLabel ?? 'Enter API key'}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowApiKey(!showApiKey)}
              >
                {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          {provider?.secretLabel !== null && (
          <div className="space-y-2">
            <Label htmlFor="api-secret">{provider?.secretLabel ?? 'API Secret'}</Label>
            <div className="relative">
              <Input
                id="api-secret"
                type={showApiSecret ? 'text' : 'password'}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder={provider?.secretLabel ?? 'Enter API secret'}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowApiSecret(!showApiSecret)}
              >
                {showApiSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          )}

          {provider?.fields.map((field) => (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={`courier-${field.key}`}>{field.label}</Label>
              <Input
                id={`courier-${field.key}`}
                type={field.secret ? 'password' : 'text'}
                autoComplete={field.secret ? 'new-password' : 'off'}
                value={settings[field.key] ?? ''}
                onChange={(e) => setSetting(field.key, e.target.value)}
              />
            </div>
          ))}

          {provider && (
            <div className="space-y-2">
              <Button type="button" variant="secondary" className="w-full" disabled={testing} onClick={runTest}>
                {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {provider.hasStore ? 'সংযোগ পরীক্ষা ও Store লোড করুন' : 'সংযোগ পরীক্ষা করুন'}
              </Button>
              {testResult && (
                <p role="status" className={`text-sm ${testResult.ok ? 'text-primary' : 'text-destructive'}`}>
                  {testResult.text}
                </p>
              )}
            </div>
          )}

          {provider?.hasStore && (
            <div className="space-y-2">
              <Label htmlFor="courier-store">Pickup Store{provider.code === 'redx' ? ' (ঐচ্ছিক)' : ' *'}</Label>
              <select
                id="courier-store"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={settings.store_id ?? ''}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, store_id: e.target.value, store_label: stores.find((x) => x.id === e.target.value)?.name ?? '' }))
                }
              >
                <option value="">{stores.length ? 'Store বাছাই করুন' : 'আগে সংযোগ পরীক্ষা করুন'}</option>
                {settings.store_id && !stores.some((x) => x.id === settings.store_id) && (
                  <option value={settings.store_id}>{settings.store_label || settings.store_id}</option>
                )}
                {stores.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <Label htmlFor="is-active" className="font-medium">
                Active
              </Label>
              <p className="text-sm text-muted-foreground">
                Enable this courier for order assignments
              </p>
            </div>
            <Switch
              id="is-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {courier ? 'Update' : 'Add'} Courier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CourierForm;
