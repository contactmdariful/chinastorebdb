import { cn } from '@/lib/utils';

export interface ViewTab { value: string; label: string; count?: number; tone?: 'danger' | 'warning' }

/** Pill tabs with counts above a list (All · Active · Inactive …). */
export default function ViewTabs({ tabs, value, onChange, label }: { tabs: ViewTab[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1.5">
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button key={t.value} type="button" role="tab" aria-selected={active} onClick={() => onChange(t.value)}
            className={cn('h-8 rounded-full border px-3 text-xs font-medium transition-colors',
              active ? 'border-foreground bg-foreground text-background' : 'bg-background hover:bg-muted',
              !active && t.tone === 'danger' && 'text-destructive', !active && t.tone === 'warning' && 'text-amber-700')}>
            {t.label}{t.count !== undefined && <span className={cn('ml-1.5', active ? 'opacity-80' : 'text-muted-foreground')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
