import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface BulkAction { key: string; label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }

/** Floats at the bottom while rows are selected: how many, what can be done with them, and clear. */
export default function BulkBar({ count, noun, actions, onClear, busy }: { count: number; noun: string; actions: BulkAction[]; onClear: () => void; busy?: boolean }) {
  if (count === 0) return null;
  return (
    <div role="toolbar" aria-label="Bulk actions"
      className="fixed inset-x-2 bottom-3 z-40 mx-auto flex max-w-fit flex-wrap items-center gap-1.5 rounded-2xl bg-foreground p-2 pl-4 text-background shadow-2xl sm:bottom-6">
      <span className="mr-1 text-sm font-semibold">{count} {noun}{count === 1 ? '' : 's'} selected</span>
      {actions.map((a) => (
        <Button key={a.key} type="button" size="sm" disabled={busy || a.disabled} onClick={a.onClick}
          className={cn('h-8 gap-1.5 border-0 text-xs', a.danger ? 'bg-red-800 text-white hover:bg-red-700' : 'bg-white/10 text-background hover:bg-white/20')}>
          {a.icon}{a.label}
        </Button>
      ))}
      <button type="button" onClick={onClear} aria-label="Clear selection" className="ml-1 rounded-md p-1.5 text-background/70 hover:bg-white/10"><X className="h-4 w-4" /></button>
    </div>
  );
}
