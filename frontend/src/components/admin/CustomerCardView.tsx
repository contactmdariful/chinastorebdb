import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Eye, Ban, Trash2, AlertTriangle, CheckCircle } from 'lucide-react';
import type { Customer } from '@/types/database';

interface CustomerCardViewProps {
  customers: Customer[];
  onViewDetails: (customer: Customer) => void;
  onToggleBlock: (customer: Customer) => void;
  onDelete: (id: string) => void;
  getRiskBadge: (score: number) => React.ReactNode;
}

const CustomerCardView = ({
  customers,
  onViewDetails,
  onToggleBlock,
  onDelete,
  getRiskBadge,
}: CustomerCardViewProps) => {
  return (
    <div className="space-y-3">
      {customers.map((customer) => (
        <Card key={customer.id} className="overflow-hidden">
          <CardContent className="p-4 space-y-3">
            {/* Top: Name + Status */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-medium text-sm truncate">{customer.name}</h3>
                <p className="text-xs text-muted-foreground">{customer.phone}</p>
                {customer.email && (
                  <p className="text-xs text-muted-foreground truncate">{customer.email}</p>
                )}
              </div>
              {customer.is_blocked ? (
                <Badge variant="destructive" className="gap-1 shrink-0 text-xs">
                  <Ban className="h-3 w-3" /> Blocked
                </Badge>
              ) : (
                <Badge variant="secondary" className="bg-green-500/20 text-green-700 dark:text-green-400 gap-1 shrink-0 text-xs">
                  <CheckCircle className="h-3 w-3" /> Active
                </Badge>
              )}
            </div>

            {/* Stats row */}
            <div className="flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-muted-foreground">Orders:</span>
                <span className="font-medium">{customer.total_orders}</span>
              </div>
              <div className="flex items-center gap-1 text-green-600">
                <span>✓ {customer.successful_orders}</span>
              </div>
              <div className="flex items-center gap-1 text-red-600">
                <span>✕ {customer.cancelled_orders}</span>
              </div>
              <div className="ml-auto">{getRiskBadge(customer.risk_score)}</div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-1 pt-1 border-t">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onViewDetails(customer)}>
                <Eye className="h-4 w-4" />
              </Button>
              <Button
                variant={customer.is_blocked ? 'outline' : 'destructive'}
                size="icon"
                className="h-8 w-8"
                onClick={() => onToggleBlock(customer)}
              >
                <Ban className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => onDelete(customer.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default CustomerCardView;
