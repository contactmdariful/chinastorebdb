import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { fetchSuggestions, SUGGEST_MIN_CHARS, type Suggestion } from '@/lib/searchSuggest';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { bnTaka } from '@/lib/bnNumber';
import { cn } from '@/lib/utils';

/** The typed text, once the visitor pauses for a moment (keeps requests to one per pause). */
export function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export function useSuggestions(text: string) {
  const q = useDebounced(text.trim());
  const enough = q.length >= SUGGEST_MIN_CHARS;
  const res = useQuery({
    queryKey: ['search-suggest', q.toLowerCase()],
    enabled: enough,
    queryFn: ({ signal }) => fetchSuggestions(q, signal),
    staleTime: 5 * 60_000, gcTime: 10 * 60_000, retry: false, refetchOnWindowFocus: false,
  });
  const pending = text.trim().length >= SUGGEST_MIN_CHARS && (q !== text.trim() || res.isFetching);
  return { items: enough ? (res.data ?? []) : [], pending, enough: text.trim().length >= SUGGEST_MIN_CHARS };
}

/**
 * Drop-down under a search box: matching products with photo, name and price.
 * Row index `items.length` is the "see all results" row. Mouse-down is cancelled so the input keeps focus until a row is chosen.
 */
export default function SearchSuggestions({ items, pending, text, active, onActive, onPick, onAll, className }: {
  items: Suggestion[]; pending: boolean; text: string; active: number;
  onActive: (i: number) => void; onPick: (s: Suggestion) => void; onAll: () => void; className?: string;
}) {
  const none = !pending && items.length === 0;
  return (
    <div role="listbox" aria-label="Product suggestions" onMouseDown={(e) => e.preventDefault()}
      className={cn('absolute left-0 right-0 top-full z-[70] mt-2 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl animate-in fade-in slide-in-from-top-1 duration-100', className)}>
      {items.map((s, i) => (
        <button key={s.id} type="button" role="option" aria-selected={active === i} onMouseEnter={() => onActive(i)} onClick={() => onPick(s)}
          className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors', active === i ? 'bg-muted' : 'hover:bg-muted/60')}>
          {s.image
            ? <img src={getOptimizedImageUrl(s.image, 112)} alt="" width={48} height={48} loading="lazy" decoding="async" className="h-12 w-12 shrink-0 rounded-lg border bg-white object-cover" />
            : <span className="h-12 w-12 shrink-0 rounded-lg bg-muted" />}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm font-medium leading-snug">{s.name}</span>
            <span className="mt-0.5 block text-sm">
              <span className="font-bold text-primary">{bnTaka(s.price)}</span>
              {s.comparePrice && s.comparePrice > s.price && <span className="ml-1.5 text-xs text-muted-foreground line-through">{bnTaka(s.comparePrice)}</span>}
            </span>
          </span>
        </button>
      ))}
      {pending && items.length === 0 && <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Searching…</div>}
      {none && <div className="px-4 py-3 text-sm text-muted-foreground">No product found for “{text.trim()}”</div>}
      <button type="button" role="option" aria-selected={active === items.length} onMouseEnter={() => onActive(items.length)} onClick={onAll}
        className={cn('flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm font-semibold text-primary', active === items.length ? 'bg-muted' : 'hover:bg-muted/60')}>
        <Search className="h-4 w-4" />See all results for “{text.trim()}”
      </button>
    </div>
  );
}
