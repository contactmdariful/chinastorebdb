import { Banknote } from 'lucide-react';
import ProviderBadge from '@/components/ProviderBadge';
import { usePaymentProviders } from '@/lib/onlinePayment';
import { cn } from '@/lib/utils';

/**
 * Cash on Delivery is always offered; each online provider the store owner switched on is added below it.
 */
export default function PaymentMethodPicker({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const { data: providers = [] } = usePaymentProviders();
  const option = (id: string, children: React.ReactNode, hint: string) => (
    <label key={id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors', value === id ? 'border-primary bg-primary/5' : 'hover:bg-muted/50', disabled && 'opacity-60')}>
      <input type="radio" name="payment-method" className="h-4 w-4" checked={value === id} disabled={disabled} onChange={() => onChange(id)} />
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </label>
  );
  // Only one way to pay: nothing to choose.
  if (providers.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="payment-method-picker">
      <p className="text-sm font-medium">পেমেন্ট পদ্ধতি</p>
      {option('cod', <><Banknote className="h-5 w-5 text-green-600" aria-hidden /><span className="text-sm font-medium">ক্যাশ অন ডেলিভারি</span></>, 'পণ্য হাতে পেয়ে')}
      {providers.map((p) => option(p.id, <ProviderBadge id={p.id} label={p.label} logoUrl={p.logo_url} />, 'কার্ড / মোবাইল ব্যাংকিং'))}
    </div>
  );
}
