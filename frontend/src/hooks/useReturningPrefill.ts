import { useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { supabase } from '@/integrations/supabase/client';
import { phoneKey } from '@/lib/customerLookup';
import { BD_DISTRICTS } from '@/lib/bdDistricts';

/** The district written in a saved address (Bengali or English name), if any. */
export function districtInAddress(address: string): string | null {
  const a = address.toLowerCase();
  const hit = BD_DISTRICTS.filter((d) => address.includes(d.bn) || a.includes(d.en.toLowerCase()))
    .sort((x, y) => Math.max(a.lastIndexOf(y.en.toLowerCase()), address.lastIndexOf(y.bn)) - Math.max(a.lastIndexOf(x.en.toLowerCase()), address.lastIndexOf(x.bn)));
  return hit[0]?.bn ?? null;
}

type Fields = { name?: string; phone?: string; address?: string };

/**
 * Checkout: a returning customer types their mobile number and their last delivery name / address are filled in
 * (only empty fields; anything typed stays). The server answers only on the browser that already ordered with
 * that number, so nobody can read a stranger's address by typing their number.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useReturningPrefill(form: UseFormReturn<any>, phone: string, active: boolean, onDistrict?: (bn: string) => void) {
  const [prefilled, setPrefilled] = useState(false);
  const tried = useRef(new Set<string>());
  const key = phoneKey(phone);
  useEffect(() => {
    if (!active || !key || tried.current.has(key)) return;
    tried.current.add(key);
    let cancelled = false;
    supabase.functions.invoke('customer-auth', { body: { action: 'returning-prefill', phone: '0' + key } }).then(({ data }) => {
      if (cancelled || !data?.found) return;
      const f = form as UseFormReturn<Fields>;
      let changed = false;
      if (!f.getValues('name')?.trim() && data.name) { f.setValue('name', data.name as string, { shouldValidate: true, shouldDirty: true }); changed = true; }
      if (!f.getValues('address')?.trim() && data.address) {
        f.setValue('address', data.address as string, { shouldValidate: true, shouldDirty: true });
        const d = districtInAddress(data.address);
        if (d) onDistrict?.(d);
        changed = true;
      }
      if (changed) setPrefilled(true);
    }).catch(() => { /* typing by hand still works */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active]);
  return prefilled;
}
