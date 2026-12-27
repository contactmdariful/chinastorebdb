import { DatabaseBackup, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { KIND_LABEL, downloadBackup, formatBytes, useBackups, useRunBackup } from '@/lib/backups';

const when = (t: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

/** Admins: the backups kept on the server, a "Back up now" button and downloads. */
export default function BackupSettings() {
  const { isAdmin, isSuperAdmin } = useAuth();
  const allowed = isAdmin || isSuperAdmin;
  const { data, isLoading, error } = useBackups();
  const run = useRunBackup();
  if (!allowed) return <p className="text-sm text-muted-foreground">Only an admin can use backups.</p>;
  if (isLoading || !data) return error ? <p className="text-sm text-red-600">Could not load: {(error as Error).message}</p> : <Skeleton className="h-64 w-full" />;
  const s = data.state;
  const waiting = !!s.requested_at;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><DatabaseBackup className="h-4 w-4" />Backups
            <Badge variant={s.stale ? 'destructive' : 'default'}>{s.stale ? 'No recent backup' : 'Up to date'}</Badge></CardTitle>
          <CardDescription>
            Every night at 3:10 am (Dhaka) the whole database is saved on the server: the last 7 days, plus a weekly copy for 5 weeks. On Sundays the uploaded images are saved too. Each file is checked after it is written.
            These files are on the same server, so download one now and then and keep it somewhere else (your computer or a drive).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{s.last_ok_at ? <>Last good backup: <strong>{when(s.last_ok_at)}</strong></> : 'No backup has been made yet.'}</p>
          {s.last_error && <p className="text-destructive">Last attempt failed{s.last_error_at ? ` (${when(s.last_error_at)})` : ''}: {s.last_error}</p>}
          {s.uploads_error && <p className="text-amber-700">Uploads were not saved: {s.uploads_error}</p>}
          {data.disk_free !== null && <p className="text-muted-foreground">Free disk space on the server: {formatBytes(data.disk_free)}</p>}
          <Button size="sm" disabled={waiting || run.isPending} onClick={() => run.mutate(undefined, { onSuccess: () => toast.success('Backup requested. It starts within a minute.'), onError: (e) => toast.error((e as Error).message) })}>
            {waiting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Backing up…</> : 'Back up now'}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Saved files</CardTitle></CardHeader>
        <CardContent>
          {data.files.length === 0 ? <p className="text-sm text-muted-foreground">Nothing saved yet.</p> : (
            <ul className="divide-y rounded-md border text-sm" data-testid="backup-files">
              {data.files.map((f) => (
                <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0"><p className="truncate font-medium">{f.name}</p>
                    <p className="text-xs text-muted-foreground">{KIND_LABEL[f.kind] ?? f.kind} · {when(f.created_at)} · {formatBytes(f.bytes)}{f.rows !== null ? ` · ${f.rows.toLocaleString('en-US')} rows` : ''}</p></div>
                  <Button size="sm" variant="outline" onClick={() => downloadBackup(f.name).catch((e) => toast.error((e as Error).message))}><Download className="mr-1.5 h-4 w-4" />Download</Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">A backup holds all customer details. Keep downloaded files private. To restore after data loss, ask for help: it replaces the current data with the file you choose.</p>
        </CardContent>
      </Card>
    </div>
  );
}
