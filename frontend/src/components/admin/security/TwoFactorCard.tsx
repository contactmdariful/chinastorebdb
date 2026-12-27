import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { deviceName, outcomeBad, outcomeLabel, useMySecurity, useTwoFactorActions } from '@/lib/twoFactor';

const when = (t: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

/** My Profile: turn two-step login (authenticator app) on or off, and see the latest sign-ins on this account. */
export default function TwoFactorCard() {
  const { data, isLoading, error } = useMySecurity();
  const act = useTwoFactorActions();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [offOpen, setOffOpen] = useState(false);
  const [password, setPassword] = useState('');
  const fail = (e: unknown) => toast.error((e as Error).message);

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (error || !data) return null;
  const on = data.two_factor.enabled;

  return (
    <Card data-testid="two-factor-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">{on ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldOff className="h-4 w-4" />}Two-step login
          <Badge variant={on ? 'default' : 'outline'}>{on ? 'On' : 'Off'}</Badge></CardTitle>
        <CardDescription>Asks for a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy) after your password, so a stolen password alone cannot open the admin panel.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {codes ? (
          <div className="space-y-2" data-testid="recovery-codes">
            <p className="font-medium">Two-step login is on. Save these recovery codes now; they are shown only once.</p>
            <p className="text-muted-foreground">Each works one time if you lose your phone. Keep them somewhere safe, not on the same phone.</p>
            <div className="grid grid-cols-2 gap-1 rounded-md border bg-muted/40 p-3 font-mono text-sm sm:grid-cols-4">{codes.map((c) => <span key={c}>{c}</span>)}</div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(codes.join('\n')).then(() => toast.success('Copied'))}>Copy codes</Button>
              <Button size="sm" onClick={() => setCodes(null)}>I saved them</Button>
            </div>
          </div>
        ) : on ? (
          <div className="space-y-3">
            <p>{data.two_factor.recovery_codes_left} recovery code{data.two_factor.recovery_codes_left === 1 ? '' : 's'} left.{data.two_factor.recovery_codes_left <= 2 && ' Turn two-step login off and on again to get new ones.'}</p>
            {offOpen ? (
              <form className="grid max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); act.disable.mutate({ password, code }, { onSuccess: () => { setOffOpen(false); setPassword(''); setCode(''); toast.success('Two-step login is off'); }, onError: fail }); }}>
                <Label htmlFor="tf-pass">Your password</Label>
                <Input id="tf-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <Label htmlFor="tf-off-code">Current code or a recovery code</Label>
                <Input id="tf-off-code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
                <div className="flex gap-2"><Button type="submit" variant="destructive" size="sm" disabled={act.disable.isPending}>Turn off</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setOffOpen(false)}>Cancel</Button></div>
              </form>
            ) : <Button variant="outline" size="sm" onClick={() => setOffOpen(true)}>Turn off</Button>}
          </div>
        ) : setup ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.confirm.mutate(code, { onSuccess: (r) => { setCodes(r.recovery_codes); setSetup(null); setCode(''); }, onError: fail }); }}>
            <p>1. Scan this with your authenticator app (or type the key in).</p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="rounded-md border bg-white p-2"><QRCodeSVG value={setup.uri} size={148} /></div>
              <p className="break-all font-mono text-xs">{setup.secret.match(/.{1,4}/g)?.join(' ')}</p>
            </div>
            <Label htmlFor="tf-code">2. Enter the 6-digit code the app shows</Label>
            <Input id="tf-code" className="max-w-[10rem]" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
            <div className="flex gap-2"><Button type="submit" size="sm" disabled={act.confirm.isPending}>Turn on</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSetup(null); setCode(''); }}>Cancel</Button></div>
          </form>
        ) : (
          <Button size="sm" disabled={act.begin.isPending} onClick={() => act.begin.mutate(undefined, { onSuccess: setSetup, onError: fail })}>Set up two-step login</Button>
        )}

        {data.events.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium">Latest sign-ins on your account</p>
            <ul className="divide-y rounded-md border text-xs">
              {data.events.slice(0, 8).map((e, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5">
                  <span className={outcomeBad(e.outcome) ? 'font-medium text-destructive' : ''}>{outcomeLabel(e.outcome)}</span>
                  <span className="text-muted-foreground">{deviceName(e.user_agent)} · {e.ip ?? '—'}</span>
                  <span className="text-muted-foreground">{when(e.created_at)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">If you see a sign-in you do not know, change your password and turn two-step login on.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
