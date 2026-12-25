import { Ban, UserCheck } from 'lucide-react';
import { useCustomerLookup, type CustomerHit } from '@/hooks/useCustomerLookup';
import { toLocalPhone } from '@/lib/adminPhone';

interface Props {
  term: string;
  open: boolean;
  onPick: (c: CustomerHit) => void;
}

/** A short list of saved customers under the phone or name box; tapping one fills in the details. */
const CustomerSuggestions = ({ term, open, onPick }: Props) => {
  const { data = [], isFetching } = useCustomerLookup(term, open);
  if (!open || data.length === 0) return null;
  return (
    <div className="rounded-md border bg-popover shadow-md" role="listbox" aria-label="Existing customers" data-testid="customer-suggestions">
      <p className="flex items-center gap-1.5 border-b px-3 py-1.5 text-xs font-medium text-muted-foreground">
        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />পুরাতন কাস্টমার{isFetching ? '…' : ''}
      </p>
      {data.map((c) => (
        <button
          key={c.id}
          type="button"
          role="option"
          aria-selected={false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(c)}
          className="flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left last:border-b-0 hover:bg-accent focus:bg-accent focus:outline-none"
        >
          <span className="flex w-full items-center justify-between gap-2 text-sm font-medium">
            <span className="truncate">{c.name}</span>
            {c.total_orders > 0 && <span className="shrink-0 text-xs font-normal text-muted-foreground">{c.total_orders} অর্ডার</span>}
          </span>
          <span className="text-xs text-muted-foreground">{toLocalPhone(c.phone) || c.phone}</span>
          {c.address && <span className="line-clamp-1 text-xs text-muted-foreground">{c.address}</span>}
          {c.is_blocked && (
            <span className="flex items-center gap-1 text-xs font-semibold text-destructive"><Ban className="h-3 w-3" aria-hidden="true" />ব্লকড কাস্টমার</span>
          )}
        </button>
      ))}
    </div>
  );
};

export default CustomerSuggestions;
