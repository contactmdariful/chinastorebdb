import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface BulkAction { key: string; label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }

/**
 * Shown right above the list while rows are selected, same look as the Orders page: how many are selected, clear,
 * and what can be done with them. It sits in the page (it does not float over the rows or the bottom of the screen).
 */
export default function BulkBar({ count, noun, actions, onClear, busy, className }: {
  count: number; noun: string; actions: BulkAction[]; onClear: () => void; busy?: boolean; className?: string;
}) {
  if (count === 0) return null;
  return (
    <div role="toolbar" aria-label="Bulk actions"
      className={cn('flex animate-fade-in flex-col items-start justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center', className)}>
      <div className="flex items-center gap-3">
        <Badge variant="secondary" className="text-sm">{count} selected</Badge>
        <Button type="button" variant="ghost" size="sm" onClick={onClear} aria-label={`Clear ${count} selected ${noun}${count === 1 ? '' : 's'}`}>
          <X className="mr-1 h-4 w-4" />Clear
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a) => (
          <Button key={a.key} type="button" size="sm" variant={a.danger ? 'destructive' : 'outline'} disabled={busy || a.disabled} onClick={a.onClick} className="gap-1.5">
            {a.icon}{a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
