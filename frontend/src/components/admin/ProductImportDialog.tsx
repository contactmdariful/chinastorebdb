import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fileToBase64 } from '@/hooks/useFinance';
import { downloadCsv } from '@/lib/csv';
import { ACTION_LABEL, TEMPLATE_COLUMNS, TEMPLATE_ROWS, attention, importProducts, type ImportResult } from '@/lib/productImport';

/** Products → Import: choose a CSV / .xlsx, check what would happen, then save. Admin / Manager only on the server. */
export default function ProductImportDialog() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ name: string; base64: string } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => { setFile(null); setResult(null); if (input.current) input.current.value = ''; };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return void toast.error('File too large (max 5 MB)');
    setBusy(true); setResult(null);
    try {
      const base64 = await fileToBase64(f);
      setFile({ name: f.name, base64 });
      setResult(await importProducts('preview', f.name, base64));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not read the file');
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await importProducts('apply', file.name, file.base64);
      toast.success(`Import done: ${r.create} added, ${r.update} updated${r.error ? `, ${r.error} skipped` : ''}`);
      ['admin-products', 'products'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      reset(); setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save');
    } finally { setBusy(false); }
  };
  const show = result ? attention(result.items) : [];

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Upload className="mr-2 h-4 w-4" />Import</Button>
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Import products</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            One product per row (CSV or .xlsx). A row with the same SKU or slug updates that product; empty cells keep the current value. Stock is used for new products only:
            change stock of existing ones with Stock count. Categories and brands must already exist.
          </p>
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" aria-label="Product file" onChange={(e) => choose(e.target.files?.[0])} />
            <Button variant="outline" className="gap-2" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{file ? 'Choose another file' : 'Choose file'}</Button>
            <Button variant="ghost" className="gap-2" onClick={() => downloadCsv('product-import-template.csv', TEMPLATE_ROWS, TEMPLATE_COLUMNS)}><Download className="h-4 w-4" />Template</Button>
          </div>
          {file && <p className="truncate text-xs text-muted-foreground">{file.name}</p>}
          {result && (
            <div className="space-y-3 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                <span><b>{result.create}</b> new</span><span><b>{result.update}</b> updated</span>
                <span className={result.error ? 'text-destructive' : ''}><b>{result.error}</b> with problems (skipped)</span>
              </div>
              {show.length > 0 && (
                <ul className="max-h-64 space-y-1.5 overflow-y-auto">
                  {show.map((i) => (
                    <li key={i.line} className="flex items-start gap-2">
                      {i.action === 'error' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : <Badge variant="outline" className="shrink-0">{ACTION_LABEL[i.action]}</Badge>}
                      <span><span className="font-medium">Line {i.line}{i.name ? ` · ${i.name}` : ''}</span>: {i.messages.join('; ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
            <Button disabled={busy || !result || result.create + result.update === 0} onClick={save}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save {result ? result.create + result.update : ''} products</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
