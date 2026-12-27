import { ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { deviceName, outcomeBad, outcomeLabel, useSecurityOverview, useTwoFactorActions } from '@/lib/twoFactor';

const when = (t: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

/** Admins: who uses two-step login, reset it for someone who lost their phone, and the latest sign-in attempts. */
export default function SecuritySettings() {
  const { isAdmin, isSuperAdmin } = useAuth();
  const allowed = isAdmin || isSuperAdmin;
  const { data, isLoading, error } = useSecurityOverview(allowed);
  const { reset } = useTwoFactorActions();
  if (!allowed) return <p className="text-sm text-muted-foreground">Only an admin can see sign-in security. Turn on your own two-step login in My Profile.</p>;
  if (isLoading || !data) return error ? <p className="text-sm text-red-600">Could not load: {(error as Error).message}</p> : <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldAlert className="h-4 w-4" />Staff sign-in security</CardTitle>
          <CardDescription>Everyone turns two-step login on for themselves in My Profile. After 5 wrong passwords or codes a sign-in is locked for 15 minutes and your admin WhatsApp numbers get an alert. {data.failed_7d} failed attempt{data.failed_7d === 1 ? '' : 's'} in the last 7 days.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <ul className="divide-y rounded-md border text-sm" data-testid="security-staff">
            {data.staff.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0"><p className="truncate font-medium">{s.email}</p><p className="text-xs text-muted-foreground">{s.roles.join(', ')}{s.last_sign_in_at ? ` · last sign-in ${when(s.last_sign_in_at)}` : ''}</p></div>
                <div className="flex items-center gap-2">
                  <Badge variant={s.two_factor ? 'default' : 'outline'}>{s.two_factor ? 'Two-step on' : 'Two-step off'}</Badge>
                  {s.two_factor && <Button size="sm" variant="outline" disabled={reset.isPending} onClick={() => { if (window.confirm(`Reset two-step login for ${s.email}? They can set it up again.`)) reset.mutate(s.id, { onSuccess: () => toast.success('Two-step login reset'), onError: (e) => toast.error((e as Error).message) }); }}>Reset</Button>}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Latest sign-in attempts (7 days)</CardTitle></CardHeader>
        <CardContent>
          {data.events.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
            <ul className="divide-y rounded-md border text-xs" data-testid="security-events">
              {data.events.map((e, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5">
                  <span className={outcomeBad(e.outcome) ? 'font-medium text-destructive' : ''}>{outcomeLabel(e.outcome)}</span>
                  <span className="truncate">{e.email}</span>
                  <span className="text-muted-foreground">{deviceName(e.user_agent)} · {e.ip ?? '—'}</span>
                  <span className="text-muted-foreground">{when(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
