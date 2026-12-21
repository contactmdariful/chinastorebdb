import { User } from 'lucide-react';
import { format } from '@/lib/bdDate';
import { assignedRiderView, type AssignedRiderFields } from '@/lib/assignedRider';

export default function AssignedRiderDetails({ parcel }: { parcel: AssignedRiderFields }) {
  const rider = assignedRiderView(parcel);
  return <section className="min-w-0 space-y-2" aria-label="Assigned rider">
    <h4 className="flex items-center gap-1 font-medium"><User className="h-3.5 w-3.5" />Assigned rider</h4>
    <dl className="space-y-2 text-sm">
      <div><dt className="text-xs text-muted-foreground">Name</dt><dd className="break-words">{rider.name ?? 'Name not provided'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Phone</dt><dd className="break-words">{rider.phone ?? 'Phone not provided'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Assigned</dt><dd>{rider.assignedAt ? format(new Date(rider.assignedAt), 'dd MMM yyyy, h:mm a') : 'Assignment time not provided'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Rider note</dt><dd className="whitespace-pre-wrap break-words">{rider.note ?? 'Rider note not provided'}</dd></div>
    </dl>
  </section>;
}