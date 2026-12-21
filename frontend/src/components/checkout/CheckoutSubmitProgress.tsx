import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Centered floating status shown while an order is being submitted, so a
 * customer never wonders whether the Confirm tap worked. Rendered `fixed`:
 * inside the checkout popup it covers the popup, on /checkout the screen.
 */
const CheckoutSubmitProgress = ({ active }: { active: boolean }) => {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) { setSeconds(0); return; }
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [active]);

  if (!active) return null;

  const hint = seconds < 6
    ? 'পেজটি বন্ধ করবেন না।'
    : 'একটু বেশি সময় লাগছে — আবার অর্ডার করবেন না, আমরা একই অর্ডারটি কনফার্ম করছি।';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm">
      <div
        role="status"
        aria-live="assertive"
        className="w-full max-w-xs rounded-2xl border border-primary/30 bg-card px-6 py-7 text-center font-bangla shadow-xl"
      >
        <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
        <p className="mt-4 text-lg font-bold text-foreground">অর্ডারটি কনফার্ম হচ্ছে</p>
        <p className="text-base font-semibold text-primary">একটু অপেক্ষা করুন…</p>
        <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
};

export default CheckoutSubmitProgress;
