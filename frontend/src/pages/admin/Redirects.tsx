import { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRedirectActions, useRedirects, validFrom, validTo } from '@/lib/redirects';

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export default function AdminRedirects() {
  const { data, isLoading, error } = useRedirects();
  const { save, remove } = useRedirectActions();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const fromOk = from.trim() === '' || validFrom(from) !== null;
  const toOk = to.trim() === '' || validTo(to);

  const add = async () => {
    const f = validFrom(from);
    if (!f) return void toast.error('The old address must look like /lp/old-name');
    if (!validTo(to)) return void toast.error('The new address must start with / or http(s)://');
    try {
      await save.mutateAsync({ from: f, to: to.trim() });
      toast.success('Redirect saved');
      setFrom(''); setTo('');
    } catch (e) { toast.error(errText(e)); }
  };
  const del = async (id: string) => {
    if (!window.confirm('Delete this redirect? The old link will stop working.')) return;
    try { await remove.mutateAsync(id); toast.success('Redirect deleted'); } catch (e) { toast.error(errText(e)); }
  };

  return (
    <AdminLayout>
      <AdminPageHeader title="Redirects" description="Old landing-page links that now lead somewhere else, so ads and shared links keep working." />
      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="redir-from">Old address</Label>
            <Input id="redir-from" placeholder="/lp/old-name" value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={!fromOk} />
            {!fromOk && <p className="text-xs text-destructive">Only /lp/… links can be redirected</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="redir-to">New address</Label>
            <Input id="redir-to" placeholder="/lp/new-name or https://…" value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={!toOk} />
            {!toOk && <p className="text-xs text-destructive">Start with / or http(s)://</p>}
          </div>
          <Button className="gap-1.5" disabled={save.isPending || !from.trim() || !to.trim() || !fromOk || !toOk} onClick={add}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add redirect
          </Button>
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{errText(error)}</p> : isLoading || !data ? <Loader2 className="h-5 w-5 animate-spin" /> : data.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No redirects yet.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Old address</TableHead><TableHead>New address</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Visits</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
            <TableBody>
              {data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="max-w-[260px] truncate font-mono text-xs">{r.from_path}</TableCell>
                  <TableCell className="max-w-[320px] truncate font-mono text-xs">{r.to_path}</TableCell>
                  <TableCell><Badge variant="outline">{r.source === 'auto' ? 'Automatic' : 'Manual'}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">{r.hits}</TableCell>
                  <TableCell><Button variant="ghost" size="icon" aria-label="Delete redirect" disabled={remove.isPending} onClick={() => del(r.id)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </AdminLayout>
  );
}
