import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

/** Courier consignment ID (written on the parcel) with one-tap copy; tracking code beside it when different. */
export default function ConsignmentLine({ id, tracking }: { id: string; tracking?: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
      <span className="text-muted-foreground">CID</span>
      <button type="button" onClick={copy} title="Copy consignment ID" className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono font-semibold hover:bg-muted/70">
        {id}{copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 opacity-60" />}
      </button>
      {tracking && tracking !== id && <span className="font-mono text-muted-foreground" title="Tracking code">{tracking}</span>}
    </div>
  );
}
