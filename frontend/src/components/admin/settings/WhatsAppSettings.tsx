import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Loader2, Save, Send, Link2, Unlink, RotateCcw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { format } from '@/lib/bdDate';
import { WA_STATUS_LABEL, WA_VARS, whatsappCall } from '@/lib/whatsapp';

type WaEvent = { label: string; group: 'admin' | 'customer'; on: boolean; body: string; default_body: string };
type WaConfig = { enabled: boolean; otp_enabled: boolean; daily_limit: number; admin_phones: string[]; events: Record<string, WaEvent> };
type WaMessage = { id: string; kind: string; order_number: string | null; phone: string; body: string; status: string; last_error: string | null; sent_at: string | null; created_at: string };
type Overview = {
  config: WaConfig;
  status: { running: boolean; state: string; qr: string | null; phone: string | null };
  server: { node: boolean; bundle: boolean };
  counts: { sent_today: number; queued: number; failed_today: number };
  admin_phones_used: string[];
  messages: WaMessage[];
};

const STATE: Record<string, { text: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  connected: { text: 'Connected', tone: 'default' },
  qr: { text: 'Scan the QR code', tone: 'secondary' },
  connecting: { text: 'Connecting…', tone: 'secondary' },
  idle: { text: 'Not linked', tone: 'outline' },
  logged_out: { text: 'Logged out — link again', tone: 'destructive' },
  offline: { text: 'Starting (within a minute)', tone: 'outline' },
};

/** Server times are UTC ("2026-12-25 16:00:00"); shown in Bangladesh time. */
const when = (t: string) => { const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z'); return isNaN(d.getTime()) ? t : format(d, 'dd MMM, h:mm a'); };

const KIND_LABEL: Record<string, string> = { otp: 'Login code', test: 'Test', manual_invoice: 'Invoice (from order)', manual_notice: 'Notice (from order)' };

export default function WhatsAppSettings() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cfg, setCfg] = useState<WaConfig | null>(null);
  const [phonesText, setPhonesText] = useState('');
  const [testPhone, setTestPhone] = useState('');

  const overview = useQuery({
    queryKey: ['whatsapp-overview'],
    queryFn: () => whatsappCall<Overview>({ action: 'overview' }),
    // While linking, refresh often so the QR code and the "Connected" state show up by themselves.
    refetchInterval: (q) => {
      const d = q.state.data as Overview | undefined;
      return d?.config.enabled && d.status.state !== 'connected' ? 3000 : 30000;
    },
  });
  const o = overview.data;

  useEffect(() => {
    if (o && !cfg) { setCfg(o.config); setPhonesText(o.config.admin_phones.join('\n')); }
  }, [o, cfg]);

  const save = useMutation({
    mutationFn: (c: WaConfig) => whatsappCall<{ config: WaConfig }>({ action: 'save', config: { ...c, admin_phones: phonesText.split(/[\n,]+/).map((p) => p.trim()).filter(Boolean) } }),
    onSuccess: (r) => { setCfg(r.config); setPhonesText(r.config.admin_phones.join('\n')); qc.invalidateQueries({ queryKey: ['whatsapp-overview'] }); toast({ title: 'WhatsApp settings saved' }); },
    onError: (e: Error) => toast({ title: 'Could not save', description: e.message, variant: 'destructive' }),
  });
  const connect = useMutation({
    mutationFn: () => whatsappCall({ action: 'connect' }),
    onSuccess: () => { toast({ title: 'QR code is coming', description: 'It appears here within a minute. Keep this page open.' }); qc.invalidateQueries({ queryKey: ['whatsapp-overview'] }); },
    onError: (e: Error) => toast({ title: 'Could not start linking', description: e.message, variant: 'destructive' }),
  });
  const disconnect = useMutation({
    mutationFn: () => whatsappCall({ action: 'disconnect' }),
    onSuccess: () => { toast({ title: 'WhatsApp unlinked' }); qc.invalidateQueries({ queryKey: ['whatsapp-overview'] }); },
    onError: (e: Error) => toast({ title: 'Could not unlink', description: e.message, variant: 'destructive' }),
  });
  const test = useMutation({
    mutationFn: () => whatsappCall({ action: 'test', phone: testPhone }),
    onSuccess: () => { toast({ title: 'Test message sent' }); qc.invalidateQueries({ queryKey: ['whatsapp-overview'] }); },
    onError: (e: Error) => toast({ title: 'Test message not sent', description: e.message, variant: 'destructive' }),
  });

  if (overview.isLoading || !cfg || !o) {
    return <div className="flex justify-center py-10">{overview.isError ? <p className="text-sm text-destructive">{(overview.error as Error).message}</p> : <Loader2 className="h-6 w-6 animate-spin" />}</div>;
  }

  const st = STATE[o.status.state] ?? { text: o.status.state, tone: 'outline' as const };
  const setEvent = (key: string, patch: Partial<WaEvent>) => setCfg({ ...cfg, events: { ...cfg.events, [key]: { ...cfg.events[key], ...patch } } });
  const groups: Array<['admin' | 'customer', string, string]> = [
    ['admin', 'Admin alerts', 'নতুন ও অসম্পূর্ণ অর্ডারের খবর আপনার নাম্বারে।'],
    ['customer', 'Customer messages', 'যেটা চালু করবেন শুধু সেটাই কাস্টমারের কাছে যাবে। অতিরিক্ত মেসেজ এড়াতে দরকারিগুলোই চালু রাখুন।'],
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>WhatsApp connection</CardTitle>
          <CardDescription className="font-bangla">আপনার নিজের একটা WhatsApp নাম্বার সাইটের সাথে "Linked device" হিসেবে যুক্ত হবে। আলাদা সিম ব্যবহার করুন, প্রধান ব্যবসার নাম্বার নয়।</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={st.tone}>{st.text}</Badge>
            {o.status.phone && o.status.state === 'connected' && <span className="text-sm">+{o.status.phone}</span>}
            <span className="text-sm text-muted-foreground">Sent today: {o.counts.sent_today} / {cfg.daily_limit} · Waiting: {o.counts.queued} · Failed today: {o.counts.failed_today}</span>
          </div>
          {(!o.server.node || !o.server.bundle) && (
            <p className="text-sm text-destructive">{!o.server.node ? 'Node.js was not found on the server.' : 'The WhatsApp connector file is missing on the server (deploy again).'}</p>
          )}
          {!o.config.enabled && <p className="text-sm text-muted-foreground font-bangla">প্রথমে নিচে "WhatsApp sending" চালু করে Save করুন, তারপর Link WhatsApp চাপুন।</p>}
          {o.status.state === 'qr' && o.status.qr && (
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <div className="rounded-lg bg-white p-3"><QRCodeSVG value={o.status.qr} size={220} level="M" /></div>
              <ol className="list-decimal space-y-1 pl-5 text-sm font-bangla">
                <li>ফোনে WhatsApp খুলুন</li>
                <li>Settings → Linked devices → Link a device</li>
                <li>এই QR কোডটি স্ক্যান করুন</li>
              </ol>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {o.status.state !== 'connected' && (
              <Button onClick={() => connect.mutate()} disabled={!o.config.enabled || connect.isPending}>
                {connect.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}Link WhatsApp
              </Button>
            )}
            {(o.status.state === 'connected' || o.status.state === 'qr') && (
              <Button variant="outline" onClick={() => { if (window.confirm('Unlink this WhatsApp number from the site?')) disconnect.mutate(); }} disabled={disconnect.isPending}>
                <Unlink className="mr-2 h-4 w-4" />Unlink
              </Button>
            )}
          </div>
          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor="wa-test">Send a test message to</Label>
              <Input id="wa-test" inputMode="tel" placeholder="01XXXXXXXXX" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} />
            </div>
            <Button variant="secondary" onClick={() => test.mutate()} disabled={!testPhone || test.isPending || o.status.state !== 'connected'}>
              {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send test
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
          <CardDescription className="font-bangla">মেসেজ একবারেই সব যায় না: প্রতি মিনিটে কয়েকটা, মাঝে বিরতি দিয়ে যায়, যাতে নাম্বার স্প্যাম হিসেবে ধরা না পড়ে।</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div><Label htmlFor="wa-on" className="text-base">WhatsApp sending</Label><p className="text-sm text-muted-foreground">Master switch for every WhatsApp message.</p></div>
            <Switch id="wa-on" checked={cfg.enabled} onCheckedChange={(v) => setCfg({ ...cfg, enabled: v })} />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div><Label htmlFor="wa-otp" className="text-base">Login code on WhatsApp</Label><p className="text-sm text-muted-foreground font-bangla">SMS-এ কোড না এলে কাস্টমার "WhatsApp-এ কোড নিন" চাপতে পারবে।</p></div>
            <Switch id="wa-otp" checked={cfg.otp_enabled} onCheckedChange={(v) => setCfg({ ...cfg, otp_enabled: v })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="wa-limit">Daily limit</Label>
              <Input id="wa-limit" type="number" min={1} max={1000} value={cfg.daily_limit} onChange={(e) => setCfg({ ...cfg, daily_limit: Number(e.target.value) || 1 })} />
              <p className="text-xs text-muted-foreground font-bangla">৩০০ রাখাই নিরাপদ।</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="wa-admins">Admin alert numbers (one per line)</Label>
              <Textarea id="wa-admins" rows={3} placeholder="01XXXXXXXXX" value={phonesText} onChange={(e) => setPhonesText(e.target.value)} />
              <p className="text-xs text-muted-foreground">Empty = the admin SMS numbers{o.admin_phones_used.length ? ` (now: ${o.admin_phones_used.join(', ')})` : ''}.</p>
            </div>
          </div>

          {groups.map(([g, title, hint]) => (
            <div key={g} className="space-y-3">
              <div><h3 className="font-semibold">{title}</h3><p className="text-sm text-muted-foreground font-bangla">{hint}</p></div>
              {Object.entries(cfg.events).filter(([, e]) => e.group === g).map(([key, e]) => (
                <div key={key} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor={`wa-ev-${key}`} className="font-medium">{e.label}</Label>
                    <Switch id={`wa-ev-${key}`} checked={e.on} onCheckedChange={(v) => setEvent(key, { on: v })} />
                  </div>
                  {e.on && (
                    <>
                      <Textarea rows={5} className="font-bangla text-sm" value={e.body} onChange={(ev) => setEvent(key, { body: ev.target.value })} />
                      {e.body !== e.default_body && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setEvent(key, { body: e.default_body })}><RotateCcw className="mr-1 h-3 w-3" />Default text</Button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
          <p className="text-xs text-muted-foreground break-words">Variables: {WA_VARS.map((v) => `{{${v}}}`).join(' ')}</p>
          <p className="text-xs text-muted-foreground font-bangla">{'{{courier_rating}}'} ও {'{{previous_orders}}'} শুধু অ্যাডমিন মেসেজে কাজ করে।</p>
          <Button onClick={() => save.mutate(cfg)} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save settings
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent messages</CardTitle><CardDescription>The last 50 WhatsApp messages and what happened to each.</CardDescription></CardHeader>
        <CardContent>
          {o.messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : (
            <div className="space-y-2">
              {o.messages.map((m) => (
                <details key={m.id} className="rounded-lg border p-3 text-sm">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                    <Badge variant={m.status === 'sent' ? 'default' : m.status === 'queued' || m.status === 'sending' ? 'secondary' : 'destructive'}>{WA_STATUS_LABEL[m.status] ?? m.status}</Badge>
                    <span className="font-medium">{KIND_LABEL[m.kind] ?? cfg.events[m.kind]?.label ?? m.kind}</span>
                    {m.order_number && <span>#{m.order_number}</span>}
                    <span className="text-muted-foreground">{m.phone}</span>
                    <span className="text-muted-foreground">{when(m.sent_at || m.created_at)}</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap font-bangla text-muted-foreground">{m.body}</p>
                  {m.last_error && <p className="mt-1 text-xs text-destructive">{m.last_error}</p>}
                </details>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
