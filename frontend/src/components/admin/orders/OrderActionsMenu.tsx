import { Eye, FileText, MessageCircle, MoreVertical, Pencil, Printer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/** One ⋮ menu per order: details, quick edit, WhatsApp invoice, parcel label (after booking), invoice, delete. */
export default function OrderActionsMenu({ orderNumber, canLabel, onView, onQuickEdit, onWhatsApp, onLabel, onInvoice, onDelete }: {
  orderNumber: string | number | null;
  canLabel: boolean;
  onView: () => void;
  onQuickEdit: () => void;
  onWhatsApp?: () => void;
  onLabel: () => void;
  onInvoice: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`More actions for order ${orderNumber}`}><MoreVertical className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Order #{orderNumber}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onView}><Eye className="mr-2 h-4 w-4" />View details</DropdownMenuItem>
        <DropdownMenuItem onSelect={onQuickEdit}><Pencil className="mr-2 h-4 w-4" />Quick edit</DropdownMenuItem>
        {onWhatsApp && <DropdownMenuItem onSelect={onWhatsApp}><MessageCircle className="mr-2 h-4 w-4 text-green-600" />Send invoice on WhatsApp</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLabel} disabled={!canLabel}>
          <Printer className="mr-2 h-4 w-4" />{canLabel ? 'Print parcel label' : 'Label after courier booking'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onInvoice}><FileText className="mr-2 h-4 w-4" />Print / download invoice</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete} className="text-red-600 focus:text-red-600"><Trash2 className="mr-2 h-4 w-4" />Move to Trash</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
