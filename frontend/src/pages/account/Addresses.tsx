import { useState } from 'react';
import { MapPin, Plus, Pencil, Trash2, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Empty, Loading, PageTitle, Panel, usePortal, useRefreshPortal } from '@/components/account/shared';
import { portal, type PortalAddress } from '@/lib/customerPortal';

const blank = { id: '', label: 'Home', name: '', phone: '', address: '', city: '', area: '' };

export default function Addresses() {
  const { data, isLoading } = usePortal<{ addresses: PortalAddress[] }>('addresses');
  const refresh = useRefreshPortal();
  const [form, setForm] = useState<typeof blank | null>(null);
  const [busy, setBusy] = useState(false);
  if (isLoading) return <Loading />;
  const list = data?.addresses ?? [];
  const run = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); refresh(); if (ok) toast.success(ok); } catch (e) { toast.error((e as Error).message); } };
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));
  const save = async () => {
    if (!form) return;
    setBusy(true);
    await run(async () => { await portal('address-save', form); setForm(null); }, 'Address saved');
    setBusy(false);
  };
  return (
    <div>
      <PageTitle title="Addresses" hint="Saved delivery addresses (up to 10)" action={<Button className="rounded-full" onClick={() => setForm({ ...blank })}><Plus className="mr-1.5 h-4 w-4" />Add Address</Button>} />
      {list.length === 0 ? <Empty icon={<MapPin className="h-6 w-6" />} title="No saved addresses" text="Add one and checkout will fill it in for you." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((a) => (
            <Panel key={a.id} className={a.is_default ? 'border-primary/40' : ''}>
              <div className="flex items-center justify-between"><p className="font-bold">{a.label}</p>{a.is_default && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">Default</span>}</div>
              <p className="mt-2 text-sm font-medium">{a.name} · {a.phone.replace(/^880/, '0')}</p>
              <p className="text-sm text-muted-foreground">{[a.address, a.area, a.city].filter(Boolean).join(', ')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => setForm({ id: a.id, label: a.label, name: a.name, phone: a.phone, address: a.address, city: a.city ?? '', area: a.area ?? '' })}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>
                {!a.is_default && <Button size="sm" variant="outline" className="rounded-full" onClick={() => run(() => portal('address-default', { id: a.id }), 'Default address updated')}><Star className="mr-1.5 h-3.5 w-3.5" />Make default</Button>}
                <Button size="sm" variant="ghost" className="rounded-full text-destructive" onClick={() => run(() => portal('address-delete', { id: a.id }), 'Address removed')}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Delete</Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit address' : 'New address'}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <Input value={form.label} onChange={set('label')} placeholder="Label (Home, Office…)" maxLength={30} />
              <Input value={form.name} onChange={set('name')} placeholder="Receiver name" maxLength={100} />
              <Input value={form.phone} onChange={set('phone')} placeholder="Phone (01XXXXXXXXX)" inputMode="tel" maxLength={14} />
              <Textarea value={form.address} onChange={set('address')} placeholder="House, road, village / area" maxLength={300} />
              <div className="grid grid-cols-2 gap-3"><Input value={form.area} onChange={set('area')} placeholder="Area / Thana" /><Input value={form.city} onChange={set('city')} placeholder="District" /></div>
              <Button className="w-full rounded-full" disabled={busy} onClick={save}>Save address</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
