/** Stock count maths: what the screen expects on the shelf, and which counted lines differ. */
export interface CountVariant { id: string; label: string; stock: number; held: number }
export interface CountLine { variant_id: string; counted: number; expected: number }
export interface CountDiff extends CountLine { label: string; diff: number }

/** On the shelf = sellable stock plus units promised to orders the courier has not picked up. */
export const onHand = (v: Pick<CountVariant, 'stock' | 'held'>) => v.stock + v.held;

/** Typed value → whole number ≥ 0, or null when blank / not a number (not counted). */
export function parseCounted(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : null;
}

export function countDiffs(variants: CountVariant[], typed: Record<string, string>): CountDiff[] {
  const out: CountDiff[] = [];
  for (const v of variants) {
    const counted = parseCounted(typed[v.id]);
    if (counted === null) continue;
    const expected = onHand(v);
    if (counted !== expected) out.push({ variant_id: v.id, counted, expected, label: v.label, diff: counted - expected });
  }
  return out;
}

export const invalidEntries = (variants: CountVariant[], typed: Record<string, string>) =>
  variants.filter((v) => (typed[v.id] ?? '').trim() !== '' && parseCounted(typed[v.id]) === null).length;
