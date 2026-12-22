import { MessageCircle } from 'lucide-react';
import { format } from '@/lib/bdDate';
import type { CourierListDisplay } from '@/lib/courierListStage';
import { courierStatusLabel } from '@/lib/courierTrackingDisplay';

export default function CourierListDetails({ display, loading, error }: {
  display?: CourierListDisplay; loading?: boolean; error?: boolean;
}) {
  if (error) return <p className="text-xs text-destructive">Courier updates unavailable — refresh to retry</p>;
  if (loading && !display) return <p className="text-xs text-muted-foreground">Loading courier updates…</p>;
  if (!display) return null;
  return <div className="max-w-64 space-y-1 text-xs leading-relaxed">
    {display.bookedAt ? <p className="text-muted-foreground">Booked: {format(new Date(display.bookedAt), 'dd MMM, hh:mm a')}</p> : <p className="text-muted-foreground">Booking time unavailable</p>}
    {display.rawStatus && <p className="text-muted-foreground">Courier: {courierStatusLabel(display.rawStatus)}</p>}
    {display.updatedAt && <p className="text-muted-foreground">Saved update: {format(new Date(display.updatedAt), 'dd MMM, hh:mm a')}</p>}
    {display.stage === 'unknown' && <p className="text-muted-foreground">Current courier update unavailable</p>}
    {display.note && <p className="flex items-start gap-1 text-foreground"><MessageCircle className="mt-0.5 h-3 w-3 shrink-0" /><span className="break-words">{display.note}</span></p>}
  </div>;
}