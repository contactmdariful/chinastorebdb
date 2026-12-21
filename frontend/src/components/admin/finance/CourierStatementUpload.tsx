import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { fileToBase64, taka, useCourierStatement, type StatementResult } from '@/hooks/useFinance';

/**
 * Steadfast → Payments → download the payment file (xlsx/csv) → upload here. Preview first; "Save charges"
 * stores each parcel's real delivery charge, COD fee and cash collected on its order. Statuses never change.
 */
export default function CourierStatementUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; base64: string } | null>(null);
  const [preview, setPreview] = useState<StatementResult | null>(null);
  const statement = useCourierStatement();

  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast.error('File too large (max 5 MB)'); return; }
    const base64 = await fileToBase64(f);
    setFile({ name: f.name, base64 });
    setPreview(null);
    statement.mutate({ action: 'preview', fileName: f.name, fileBase64: base64 }, {
      onSuccess: setPreview,
      onError: (e: Error) => toast.error(e.message || 'Could not read the file'),
    });
  };

  const apply = () => {
    if (!file) return;
    statement.mutate({ action: 'apply', fileName: file.name, fileBase64: file.base64 }, {
      onSuccess: (r) => { toast.success(`Saved courier charges for ${r.applied ?? 0} orders`); setPreview(null); setFile(null); if (input.current) input.current.value = ''; },
      onError: (e: Error) => toast.error(e.message || 'Could not save'),
    });
  };

  const mismatches = preview?.orders.filter((o) => o.status_mismatch) ?? [];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="h-4 w-4" />Courier payment file</CardTitle>
        <CardDescription>Payouts come in automatically. Use this only for a payout file from another source (xlsx or csv) — its per-parcel delivery charge is saved on each order.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <input ref={input} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="hidden"
          onChange={(e) => choose(e.target.files?.[0])} aria-label="Courier payment file" />
        <Button variant="outline" className="gap-2" onClick={() => input.current?.click()} disabled={statement.isPending}>
          {statement.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {file ? 'Choose another file' : 'Choose file'}
        </Button>
        {file && <p className="truncate text-xs text-muted-foreground">{file.name}</p>}

        {preview && (
          <div className="space-y-3 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <span><b>{preview.matched}</b> of {preview.rows} parcels matched</span>
              <span>Delivery charge <b>{taka(preview.shipping_charge_total)}</b></span>
              <span>COD fee <b>{taka(preview.cod_charge_total)}</b></span>
              <span>Cash collected <b>{taka(preview.cod_total)}</b></span>
              {preview.payment_ref && <Badge variant="secondary">{preview.payment_ref}</Badge>}
            </div>
            {preview.unmatched.length > 0 && (
              <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Not found here: {preview.unmatched.map((u) => u.consignment_id || u.tracking_code).join(', ')}</p>
            )}
            {mismatches.length > 0 && (
              <ul className="space-y-1 text-amber-700 dark:text-amber-400">
                {mismatches.map((m) => <li key={m.order_id} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />#{m.order_number}: {m.status_mismatch}</li>)}
              </ul>
            )}
            <div className="max-h-56 overflow-auto rounded border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted"><tr className="text-left">
                  <th className="p-2">Order</th><th className="p-2">Courier status</th><th className="p-2 text-right">Charge</th><th className="p-2 text-right">Customer paid</th><th className="p-2 text-right">COD fee</th>
                </tr></thead>
                <tbody>
                  {preview.orders.map((o) => (
                    <tr key={o.order_id} className="border-t">
                      <td className="p-2">#{o.order_number}</td><td className="p-2">{o.courier_status}</td>
                      <td className="p-2 text-right tabular-nums">{taka(o.shipping_charge)}</td>
                      <td className="p-2 text-right tabular-nums">{taka(o.customer_paid_shipping)}</td>
                      <td className="p-2 text-right tabular-nums">{taka(o.cod_charge)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button onClick={apply} disabled={statement.isPending || preview.matched === 0} className="gap-2">
                {statement.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Save charges for {preview.matched} orders
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
