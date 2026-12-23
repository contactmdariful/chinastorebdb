import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FlaskConical } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { landingApi, type LandingStat } from '@/lib/landingPages';
import { bnTaka } from '@/lib/bnNumber';
import { format } from '@/lib/bdDate';

const fmtBdDate = (utc: string) => { const d = new Date(utc.replace(' ', 'T') + (/[zZ+]/.test(utc.slice(10)) ? '' : 'Z')); return isNaN(d.getTime()) ? '' : format(d, 'd MMM'); };

/** How sure we can be that the two conversion rates really differ (two-proportion z-test), 0–99. */
export function confidence(oa: number, va: number, ob: number, vb: number): number {
  if (va < 1 || vb < 1) return 0;
  const pa = oa / va, pb = ob / vb, p = (oa + ob) / (va + vb);
  const se = Math.sqrt(p * (1 - p) * (1 / va + 1 / vb));
  if (!se) return 0;
  const z = Math.abs(pa - pb) / se;
  // normal CDF (Abramowitz–Stegun)
  const t = 1 / (1 + 0.2316419 * z), d = 0.3989423 * Math.exp(-z * z / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return Math.min(99, Math.round((1 - 2 * tail) * 100));
}

const pct = (o: number, v: number) => (v ? `${((o / v) * 100).toFixed(1)}%` : '-');

/** A/B tests: the ad keeps one link (/lp/A); a share of its visitors is sent to page B. Orders and visits are counted per page. */
export default function AbTests({ rows }: { rows: LandingStat[] }) {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('landing.manage');
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [share, setShare] = useState(50);
  const save = useMutation({
    mutationFn: (x: { id: string; slug: string; share: number }) => landingApi.abSave(x.id, x.slug, x.share),
    onSuccess: (_r, x) => { toast.success(x.slug ? 'A/B test is running' : 'A/B test stopped'); setA(''); setB(''); qc.invalidateQueries({ queryKey: ['admin-landing-stats'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const running = rows.filter((r) => r.ab_slug && bySlug.has(r.ab_slug));
  const inTest = new Set(running.flatMap((r) => [r.slug, r.ab_slug as string]));
  const free = rows.filter((r) => !inTest.has(r.slug));
  return (
    <Card className="mt-4"><CardContent className="space-y-4 p-4">
      <div className="flex items-center gap-2"><FlaskConical className="h-4 w-4" /><h3 className="font-semibold">A/B tests</h3></div>
      <p className="text-xs text-muted-foreground">Keep one link in your ad (page A). The share you choose of its new visitors is sent to page B; each visitor always sees the same page. Use the same product on both pages and change one thing (headline, photo, price block) to learn what sells more.</p>
      {running.length === 0 && <p className="text-sm text-muted-foreground">No test is running.</p>}
      {running.map((r) => {
        const B = bySlug.get(r.ab_slug as string)!;
        const conf = confidence(r.orders, r.views, B.orders, B.views);
        const ra = r.views ? r.orders / r.views : 0, rb = B.views ? B.orders / B.views : 0;
        const lead = ra === rb ? null : ra > rb ? 'A' : 'B';
        const enough = r.views >= 100 && B.views >= 100 && r.orders + B.orders >= 10;
        return (
          <div key={r.id} className="rounded-lg border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span><b>/lp/{r.slug}</b> vs <b>/lp/{B.slug}</b> · {100 - (r.ab_share ?? 50)}% / {r.ab_share ?? 50}%{r.ab_started_at ? ` · since ${fmtBdDate(r.ab_started_at)}` : ''}</span>
              {canManage && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => { if (confirm('Stop this test? All visitors will see page A again.')) save.mutate({ id: r.id, slug: '', share: 50 }); }}>Stop test</Button>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Page</th><th className="py-1 text-right">Visits</th><th className="py-1 text-right">Orders</th><th className="py-1 text-right">Conversion</th><th className="py-1 text-right">Revenue</th></tr></thead>
                <tbody>{[['A', r], ['B', B]].map(([k, x]) => { const s = x as LandingStat; return (
                  <tr key={k as string} className={lead === k ? 'font-semibold text-green-700' : ''}><td className="py-1">{k as string} · {s.title}</td><td className="py-1 text-right">{s.views}</td><td className="py-1 text-right">{s.orders}</td><td className="py-1 text-right">{pct(s.orders, s.views)}</td><td className="py-1 text-right">{bnTaka(Number(s.revenue))}</td></tr>); })}</tbody>
              </table>
            </div>
            <p className="mt-2 text-xs">
              {!enough ? <span className="text-muted-foreground">Not enough data yet: wait for at least 100 visits on each page and 10 orders in total.</span>
                : conf >= 95 && lead ? <span className="text-green-700">Page {lead} wins with {conf}% confidence. You can stop the test and put page {lead} in your ad.</span>
                : <span className="text-muted-foreground">No clear winner yet ({conf}% confidence; 95% is a safe bar). Keep the test running.</span>}
            </p>
          </div>);
      })}
      {canManage && free.length >= 2 && (
        <div className="grid gap-2 rounded-lg border border-dashed p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="space-y-1 text-xs">Page A (the link in your ad)<Select value={a} onValueChange={setA}><SelectTrigger className="h-9"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent>{free.filter((x) => x.live).map((x) => <SelectItem key={x.id} value={x.id}>{x.title} · /lp/{x.slug}</SelectItem>)}</SelectContent></Select></label>
          <label className="space-y-1 text-xs">Page B (new version)<Select value={b} onValueChange={setB}><SelectTrigger className="h-9"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent>{free.filter((x) => x.id !== a).map((x) => <SelectItem key={x.id} value={x.slug}>{x.title} · /lp/{x.slug}{x.live ? '' : ' (not live)'}</SelectItem>)}</SelectContent></Select></label>
          <label className="space-y-1 text-xs">Visitors to B: {share}%<input type="range" min={10} max={90} step={10} value={share} onChange={(e) => setShare(+e.target.value)} className="block w-full sm:w-32" /></label>
          <Button disabled={!a || !b || save.isPending} onClick={() => save.mutate({ id: a, slug: b, share })}>Start test</Button>
          {b && !bySlug.get(b)?.live && <p className="text-xs text-amber-700 sm:col-span-4">Page B is not live, so nobody will be sent to it until you publish it.</p>}
        </div>)}
      <p className="text-[11px] text-muted-foreground">To look at page A yourself while a test runs, open /lp/&lt;slug&gt;?ab=off. Numbers above use the date range chosen at the top.</p>
    </CardContent></Card>
  );
}
