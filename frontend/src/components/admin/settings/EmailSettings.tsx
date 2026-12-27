import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { format } from '@/lib/bdDate';
import {
  useMailConfig, useSaveMailConfig, useSendTestMail, useMailDns, useMailLog, useRetryMail,
  type MailConfig, type MailConfigInput, type DnsFinding,
} from '@/hooks/useSiteMail';

const VARIABLES = ['{{name}}', '{{full_name}}', '{{order_number}}', '{{items}}', '{{items_priced}}', '{{total}}', '{{shipping}}', '{{tracking_code}}', '{{tracking_link}}', '{{phone_local}}', '{{address}}', '{{admin_url}}', '{{site_name}}'];
const STATUS_STYLE: Record<string, string> = {
  sent: 'bg-green-100 text-green-800', queued: 'bg-sky-100 text-sky-800', sending: 'bg-sky-100 text-sky-800',
  failed: 'bg-red-100 text-red-700', expired: 'bg-muted text-muted-foreground',
};
/** The server sends UTC wall time as "YYYY-MM-DD HH:MM:SS". */
const when = (v: string) => { const d = new Date(v.includes('T') ? v : `${v.replace(' ', 'T')}Z`); return Number.isNaN(d.getTime()) ? v : format(d, 'dd MMM, h:mm a'); };
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

function Finding({ label, f }: { label: string; f: DnsFinding }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <span aria-hidden className={f.ok ? 'text-green-600' : 'text-red-600'}>{f.ok ? '✓' : '✗'}</span>
      <span><strong>{label}</strong>: {f.hint}{f.record && <code className="mt-1 block break-all rounded bg-muted px-1.5 py-1 text-xs">{f.record}</code>}</span>
    </li>
  );
}

/** The shop's own SMTP e-mail: connection, test mail, deliverability check, mail texts and the sent / failed log. */
export default function EmailSettings() {
  const { data, isLoading, error } = useMailConfig();
  const save = useSaveMailConfig();
  const test = useSendTestMail();
  const dns = useMailDns();
  const retry = useRetryMail();
  const { toast } = useToast();
  const [form, setForm] = useState<MailConfig | null>(null);
  const [password, setPassword] = useState('');
  const [alerts, setAlerts] = useState('');
  const [testTo, setTestTo] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [logStatus, setLogStatus] = useState('');
  const log = useMailLog(logStatus);
  useEffect(() => { if (data) { setForm(data.config); setAlerts(data.config.alert_emails.join('\n')); } }, [data]);
  if (isLoading || !form) return error ? <p className="text-sm text-red-600">Could not load: {(error as Error).message}</p> : <Skeleton className="h-64 w-full" />;
  const set = <K extends keyof MailConfig>(k: K, v: MailConfig[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const ev = (key: string, patch: Partial<MailConfig['events'][string]>) => setForm((f) => (f ? { ...f, events: { ...f.events, [key]: { ...f.events[key], ...patch } } } : f));
  const payload = (): Partial<MailConfigInput> => {
    const { has_password: _hp, ...rest } = form;
    return { ...rest, alert_emails: alerts.split(/[\s,;]+/).filter(Boolean), ...(password ? { password } : {}) };
  };
  const onSave = () => save.mutate(payload(), {
    onSuccess: () => { setPassword(''); toast({ title: 'E-mail settings saved' }); },
    onError: (e) => toast({ title: 'Not saved', description: (e as Error).message, variant: 'destructive' }),
  });
  const onTest = () => {
    // Save first so the test uses exactly what is on the screen.
    save.mutate(payload(), {
      onSuccess: () => { setPassword(''); test.mutate(testTo.trim(), { onSuccess: setTestResult, onError: (e) => setTestResult({ ok: false, error: (e as Error).message }) }); },
      onError: (e) => toast({ title: 'Not saved', description: (e as Error).message, variant: 'destructive' }),
    });
  };
  const counts = log.data?.counts ?? {};

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>E-mail (SMTP)</CardTitle>
          <CardDescription>Send order mails, staff alerts and password-reset mails from your own mailbox. Use the details your hosting or mail provider gives you. The password is stored encrypted and is never shown again.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div><Label htmlFor="em-enabled">Send e-mail</Label>
              <p className="text-sm text-muted-foreground">Off by default. While off, nothing is sent (you can still send a test mail below).</p></div>
            <Switch id="em-enabled" checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="em-host">SMTP host</Label><Input id="em-host" placeholder="mail.yourdomain.com" value={form.host} onChange={(e) => set('host', e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="em-port">Port</Label><Input id="em-port" inputMode="numeric" value={form.port} onChange={(e) => set('port', num(e.target.value))} /></div>
              <div className="space-y-1.5"><Label htmlFor="em-enc">Security</Label>
                <Select value={form.encryption} onValueChange={(v) => { set('encryption', v as 'tls' | 'ssl'); set('port', v === 'ssl' ? 465 : 587); }}>
                  <SelectTrigger id="em-enc"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="tls">STARTTLS (587)</SelectItem><SelectItem value="ssl">SSL/TLS (465)</SelectItem></SelectContent>
                </Select></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="em-user">Username</Label><Input id="em-user" autoComplete="off" value={form.username} onChange={(e) => set('username', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="em-pass">Password</Label>
              <Input id="em-pass" type="password" autoComplete="new-password" value={password} placeholder={form.has_password ? 'Saved — leave empty to keep it' : ''} onChange={(e) => setPassword(e.target.value)} />
              {form.has_password && <button type="button" className="text-xs text-red-600 underline" onClick={() => save.mutate({ clear_password: true }, { onSuccess: () => toast({ title: 'Password removed' }) })}>Remove the saved password</button>}
            </div>
            <div className="space-y-1.5"><Label htmlFor="em-from">From address</Label><Input id="em-from" type="email" placeholder="orders@yourdomain.com" value={form.from_address} onChange={(e) => set('from_address', e.target.value)} />
              <p className="text-xs text-muted-foreground">Use an address on your own domain (not Gmail / Yahoo), or mail lands in spam.</p></div>
            <div className="space-y-1.5"><Label htmlFor="em-name">From name</Label><Input id="em-name" value={form.from_name} onChange={(e) => set('from_name', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="em-reply">Reply-to (optional)</Label><Input id="em-reply" type="email" value={form.reply_to} onChange={(e) => set('reply_to', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="em-limit">Mails per day (limit)</Label><Input id="em-limit" inputMode="numeric" value={form.daily_limit} onChange={(e) => set('daily_limit', num(e.target.value))} />
              <p className="text-xs text-muted-foreground">Sent today: {log.data?.sent_today ?? data?.sent_today ?? 0}. Shared hosting usually allows 100–500 an hour.</p></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="em-alerts">Staff alert addresses (one per line)</Label>
            <Textarea id="em-alerts" rows={3} value={alerts} onChange={(e) => setAlerts(e.target.value)} placeholder="owner@yourdomain.com" /></div>
          <div className="flex flex-wrap items-end gap-3 rounded-md border p-3">
            <div className="min-w-[14rem] flex-1 space-y-1.5"><Label htmlFor="em-test">Send a test mail to</Label><Input id="em-test" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" /></div>
            <Button type="button" variant="outline" disabled={!testTo.trim() || save.isPending || test.isPending} onClick={onTest}>{test.isPending ? 'Sending…' : 'Save & send test'}</Button>
            {testResult && <p role="status" className={`basis-full text-sm ${testResult.ok ? 'text-green-700' : 'text-red-600'}`}>{testResult.ok ? 'Sent. Check the inbox (and spam) of that address.' : `Failed: ${testResult.error}`}</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Will it reach the inbox?</CardTitle>
          <CardDescription>Checks your From domain's SPF, DKIM and DMARC records. Without them Gmail and others often send your mail to spam.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button type="button" size="sm" variant="outline" disabled={dns.isPending || !form.from_address} onClick={() => dns.mutate(undefined, { onError: (e) => toast({ title: 'Check failed', description: (e as Error).message, variant: 'destructive' }) })}>{dns.isPending ? 'Checking…' : 'Check DNS records'}</Button>
          {!form.from_address && <p className="text-xs text-muted-foreground">Save a From address first.</p>}
          {dns.data && (
            <ul className="space-y-2">
              <Finding label="SPF" f={dns.data.spf} />
              <Finding label="DKIM" f={dns.data.dkim} />
              <Finding label="DMARC" f={dns.data.dmarc} />
            </ul>
          )}
        </CardContent>
      </Card>

      {Object.entries(form.events).map(([key, e]) => (
        <Card key={key}>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div><CardTitle className="text-base">{e.label}</CardTitle>
                <CardDescription>{e.to_staff ? 'Goes to the staff alert addresses above.' : 'Goes to the e-mail address saved on the customer. Customers without one get no mail.'}</CardDescription></div>
              <Switch aria-label={`${e.label} on`} checked={e.on} onCheckedChange={(v) => ev(key, { on: v })} />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5"><Label htmlFor={`em-s-${key}`}>Subject</Label><Input id={`em-s-${key}`} maxLength={200} value={e.subject} onChange={(x) => ev(key, { subject: x.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor={`em-b-${key}`}>Message</Label><Textarea id={`em-b-${key}`} rows={7} maxLength={5000} value={e.body} onChange={(x) => ev(key, { body: x.target.value })} /></div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Variables: {VARIABLES.join('  ')}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => ev(key, { subject: e.default_subject, body: e.default_body })}>Use default text</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Checkout does not ask for an e-mail address, so customer mails only go to customers who have one saved on their profile. Staff alerts and password-reset mails work for everyone.</p>
      <Button onClick={onSave} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><CardTitle className="text-base">Mail log</CardTitle>
              <CardDescription>Last 30 days: {counts.sent ?? 0} sent · {counts.queued ?? 0} waiting · {counts.failed ?? 0} failed. A mail that fails is tried again 3 times, then stays here as failed.</CardDescription></div>
            <Select value={logStatus || 'all'} onValueChange={(v) => setLogStatus(v === 'all' ? '' : v)}>
              <SelectTrigger className="w-36" aria-label="Filter log"><SelectValue /></SelectTrigger>
              <SelectContent>{['all', 'sent', 'queued', 'failed', 'expired'].map((s) => <SelectItem key={s} value={s}>{s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {log.isLoading ? <Skeleton className="h-24 w-full" /> : !log.data?.messages.length ? <p className="text-sm text-muted-foreground">No mail yet.</p> : (
            <div className="space-y-2">
              {log.data.messages.map((m) => (
                <div key={m.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.subject}</p>
                    <p className="truncate text-xs text-muted-foreground">{m.to_email} · {when(m.created_at)}</p>
                    {m.last_error && m.status !== 'sent' && <p className="mt-1 break-words text-xs text-red-600">{m.last_error}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={STATUS_STYLE[m.status] ?? ''}>{m.status}</Badge>
                    {(m.status === 'failed' || m.status === 'expired') && <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(m.id)}>Retry</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
