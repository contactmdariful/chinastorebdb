import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { downloadCsv } from '@/lib/csv';
import { countDiffs, invalidEntries, onHand, type CountVariant } from '@/lib/stockCount';

/** Count what is really on the shelf, see the differences, apply them in one go. Admin / Manager only on the server. */
export default function StockCountDialog({ variants, canApply }: { variants: CountVariant[]; canApply: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState('');
  const diffs = useMemo(() => countDiffs(variants, typed), [variants, typed]);
  const bad = invalidEntries(variants, typed);
  const shown = useMemo(() => variants.filter((v) => v.label.toLowerCase().includes(filter.trim().toLowerCase())), [variants, filter]);
  const counted = variants.filter((v) => (typed[v.id] ?? '').trim() !== '').length;

  const apply = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('admin_stock_count_apply' as never, { _lines: diffs.map(({ variant_id, counted, expected }) => ({ variant_id, counted, expected })), _note: note } as never);
      if (error) throw error;
      return data as unknown as { applied: unknown[]; skipped: Array<{ variant_id: string; reason: string }> };
    },
    onSuccess: (r) => {
      ['admin-inventory', 'admin-inventory-variants', 'admin-stock-held', 'recent-stock-adjustments', 'admin-low-stock', 'stock-adjustment-history'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (r.skipped.length) toast.warning(`${r.applied.length} updated. ${r.skipped.length} skipped because their stock changed while you were counting: count those again.`);
      else toast.success(`Stock count applied: ${r.applied.length} ${r.applied.length === 1 ? 'item' : 'items'} updated`);
      setTyped(Object.fromEntries(Object.entries(typed).filter(([id]) => r.skipped.some((s) => s.variant_id === id))));
      if (!r.skipped.length) setOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not apply the count'),
  });

  const sheet = () => downloadCsv(`count-sheet-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })}.csv`,
    variants.map((v) => ({ Item: v.label, 'On shelf (system)': onHand(v), Counted: '' })), ['Item', 'On shelf (system)', 'Counted']);

  return (
    <>
      <Button variant="outline" className="gap-1.5" onClick={() => setOpen(true)}><ClipboardCheck className="h-4 w-4" />Stock count</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Stock count</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Count what is physically there, including parcels waiting for the courier. Leave a row empty to skip it. Differences are applied only when you press Apply.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-xs" placeholder="Filter items" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={sheet}><Download className="h-4 w-4" />Printable count sheet</Button>
            <span className="ml-auto text-sm text-muted-foreground">{counted} counted · {diffs.length} differ</span>
          </div>
          <Table>
            <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">System</TableHead><TableHead className="w-28">Counted</TableHead><TableHead className="text-right">Difference</TableHead></TableRow></TableHeader>
            <TableBody>
              {shown.map((v) => {
                const d = diffs.find((x) => x.variant_id === v.id);
                const invalid = (typed[v.id] ?? '').trim() !== '' && !/^\d+$/.test((typed[v.id] ?? '').trim());
                return (
                  <TableRow key={v.id}>
                    <TableCell>{v.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{onHand(v)}{v.held > 0 && <span className="text-xs text-muted-foreground"> ({v.held} held)</span>}</TableCell>
                    <TableCell><Input type="number" min={0} step={1} inputMode="numeric" className={invalid ? 'border-destructive' : ''} value={typed[v.id] ?? ''} onChange={(e) => setTyped((t) => ({ ...t, [v.id]: e.target.value }))} /></TableCell>
                    <TableCell className={`text-right tabular-nums font-medium ${d ? (d.diff < 0 ? 'text-destructive' : 'text-emerald-600') : ''}`}>{d ? (d.diff > 0 ? `+${d.diff}` : d.diff) : ''}</TableCell>
                  </TableRow>
                );
              })}
              {shown.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">Nothing matches.</TableCell></TableRow>}
            </TableBody>
          </Table>
          <Input placeholder="Note (optional), e.g. month-end count" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          {bad > 0 && <p className="text-sm text-destructive">{bad} {bad === 1 ? 'row has' : 'rows have'} a value that is not a whole number: fix or clear it.</p>}
          {!canApply && <p className="text-sm text-muted-foreground">Applying a count needs Admin or Manager access: you can still prepare it and print the sheet.</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
            <Button disabled={!canApply || diffs.length === 0 || bad > 0 || apply.isPending}
              onClick={() => window.confirm(`Apply ${diffs.length} stock ${diffs.length === 1 ? 'difference' : 'differences'}? Each change is saved in the stock history.`) && apply.mutate()}>
              {apply.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Apply {diffs.length || ''} {diffs.length === 1 ? 'difference' : 'differences'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
