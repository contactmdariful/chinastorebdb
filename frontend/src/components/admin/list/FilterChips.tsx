import { X } from 'lucide-react';

export interface FilterChip { key: string; label: string; onRemove: () => void }

/** The filters in use, each removable, plus "Clear all" and the number of results. */
export default function FilterChips({ chips, onClear, resultLabel }: { chips: FilterChip[]; onClear: () => void; resultLabel: string }) {
  if (!chips.length) return <p className="px-4 py-2 text-xs text-muted-foreground">{resultLabel}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-xs">
      <span className="text-muted-foreground">Filters:</span>
      {chips.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-primary">
          {c.label}
          <button type="button" onClick={c.onRemove} aria-label={`Remove filter ${c.label}`} className="rounded-full hover:bg-primary/20"><X className="h-3 w-3" /></button>
        </span>
      ))}
      <button type="button" onClick={onClear} className="font-medium text-primary hover:underline">Clear all</button>
      <span className="ml-auto text-muted-foreground">{resultLabel}</span>
    </div>
  );
}
