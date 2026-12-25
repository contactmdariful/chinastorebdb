import { Link } from 'react-router-dom';
import { Facebook, Globe, MessageCircle, Phone, Search, UserPen, Instagram, Youtube, Music2, Mail } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CHANNEL_LABEL } from '@/lib/orderSource';

const LOOK: Record<string, { icon: typeof Globe; cls: string }> = {
  facebook_ad: { icon: Facebook, cls: 'bg-blue-600 text-white' }, facebook: { icon: Facebook, cls: 'bg-blue-100 text-blue-700' },
  instagram: { icon: Instagram, cls: 'bg-pink-100 text-pink-700' }, google_ad: { icon: Search, cls: 'bg-amber-500 text-white' },
  google: { icon: Search, cls: 'bg-amber-100 text-amber-800' }, tiktok_ad: { icon: Music2, cls: 'bg-black text-white' },
  tiktok: { icon: Music2, cls: 'bg-zinc-200 text-zinc-800' }, youtube: { icon: Youtube, cls: 'bg-red-100 text-red-700' },
  messenger: { icon: MessageCircle, cls: 'bg-indigo-100 text-indigo-700' }, whatsapp: { icon: MessageCircle, cls: 'bg-green-100 text-green-700' },
  call: { icon: Phone, cls: 'bg-teal-100 text-teal-700' }, comment: { icon: MessageCircle, cls: 'bg-sky-100 text-sky-700' },
  email: { icon: Mail, cls: 'bg-zinc-100 text-zinc-700' }, sms: { icon: Mail, cls: 'bg-zinc-100 text-zinc-700' },
  manual: { icon: UserPen, cls: 'bg-zinc-100 text-zinc-700' },
};

export interface SourceFields { src_channel?: string | null; utm_campaign?: string | null; utm_term?: string | null; utm_content?: string | null; utm_source?: string | null; utm_medium?: string | null; ad_id?: string | null; adset_id?: string | null; campaign_id?: string | null; src_referrer?: string | null }

export function sourceRows(o: SourceFields): [string, string][] {
  return ([['Campaign', o.utm_campaign], ['Ad set', o.utm_term], ['Ad', o.utm_content], ['utm_source / medium', [o.utm_source, o.utm_medium].filter(Boolean).join(' / ')],
    ['Campaign ID', o.campaign_id], ['Ad set ID', o.adset_id], ['Ad ID', o.ad_id], ['Came from site', o.src_referrer]] as [string, string | null | undefined][])
    .filter((r): r is [string, string] => !!r[1]);
}

/** A small chip with where the order came from; click shows the campaign / ad set / ad. Nothing for unknown (old) orders. */
export default function SourceBadge({ order, className = '' }: { order: SourceFields; className?: string }) {
  const ch = order.src_channel;
  if (!ch || ch === 'direct') return null;
  const look = LOOK[ch] ?? { icon: Globe, cls: 'bg-zinc-100 text-zinc-700' };
  const Icon = look.icon;
  const label = CHANNEL_LABEL[ch] ?? ch;
  const rows = sourceRows(order);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" title={`${label}${order.utm_content ? ` · ${order.utm_content}` : ''}`} aria-label={`Order source: ${label}`} data-testid="order-source-badge"
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[10px] font-semibold ${look.cls} ${className}`}>
          <Icon className="h-3 w-3" aria-hidden />{ch.endsWith('_ad') ? 'Ad' : null}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3 text-sm" onClick={(e) => e.stopPropagation()}>
        <p className="font-semibold">{label}</p>
        {rows.length ? <dl className="mt-2 space-y-1 text-xs">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[90px_1fr] gap-2"><dt className="text-muted-foreground">{k}</dt><dd className="break-all">{v}</dd></div>)}</dl>
          : <p className="mt-1 text-xs text-muted-foreground">{ch === 'facebook' ? 'From a Facebook link without ad tags. Add the URL parameters to your ads to see which ad.' : 'No campaign details.'}</p>}
        <Link to="/admin/reports?tab=sources" className="mt-2 block text-xs text-primary hover:underline">Orders by source & ad</Link>
      </PopoverContent>
    </Popover>
  );
}
