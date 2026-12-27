import { useQuery } from '@tanstack/react-query';
import { format } from '@/lib/bdDate';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { History } from 'lucide-react';

const LABELS: Record<string, string> = {
  created: 'Order placed',
  return_inspected: 'Return inspected',
};

const parts = (d: unknown): { kind?: string; user_name?: string } => {
  try { return (typeof d === 'string' ? JSON.parse(d) : d) ?? {}; } catch { return {}; }
};

const describe = (e: any) => {
  if (e.event_type === 'note_added') {
    const d = parts(e.details);
    return `Note${d.user_name ? ` by ${d.user_name}` : ''}${d.kind ? ` (${d.kind})` : ''}: ${e.new_value ?? ''}`;
  }
  if (e.event_type === 'recovery_sent') return `Recovery message sent: ${e.new_value ?? ''}`;
  if (e.event_type === 'email_sent') return `E-mail ${e.new_value ?? ''}`;
  if (e.event_type === 'assigned') return e.new_value ? `Assigned to ${e.new_value}${e.old_value ? ` (was ${e.old_value})` : ''}` : `Unassigned${e.old_value ? ` (was ${e.old_value})` : ''}`;
  if (LABELS[e.event_type]) return LABELS[e.event_type];
  const field = (e.field ?? '').replace(/_/g, ' ');
  if (e.field === 'admin_notes') return 'Admin note updated';
  return `${field.charAt(0).toUpperCase() + field.slice(1)}: ${e.old_value ?? '—'} → ${e.new_value ?? '—'}`;
};

const OrderTimeline = ({ orderId }: { orderId: string }) => {
  const { data = [] } = useQuery({
    queryKey: ['order-events', orderId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('order_events')
        .select('*').eq('order_id', orderId).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as any[];
    },
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2"><History className="h-4 w-4" /> Order History</CardTitle>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No history recorded yet.</p>
        ) : (
          <ol className="space-y-2 border-l pl-4">
            {data.map((e) => (
              <li key={e.id} className="text-sm min-w-0 break-words [overflow-wrap:anywhere]">
                <div className="font-medium">{describe(e)}</div>
                <div className="text-xs text-muted-foreground">
                  {format(new Date(e.created_at), 'dd MMM yyyy, h:mm a')} · {e.source}
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
};

export default OrderTimeline;
