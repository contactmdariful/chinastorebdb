import { customerNote } from "@/lib/orderNotes";
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { canShip } from '@/lib/orderLifecycle';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { 
  Truck, 
  Loader2, 
  CheckCircle2, 
  XCircle, 
  Package,
  AlertCircle 
} from 'lucide-react';
import { Order } from '@/types/database';
import { useCreateConsignment } from '@/hooks/useCourier';
import { useQueryClient } from '@tanstack/react-query';

interface Courier {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
}

interface BulkShippingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedOrders: Order[];
  onComplete: () => void;
}

interface ShippingResult {
  orderId: string;
  orderNumber: string;
  success: boolean;
  error?: string;
  trackingCode?: string;
}

const BulkShippingModal = ({
  open,
  onOpenChange,
  selectedOrders,
  onComplete,
}: BulkShippingModalProps) => {
  const [selectedCourier, setSelectedCourier] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState<ShippingResult[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const createConsignment = useCreateConsignment();
  const queryClient = useQueryClient();

  const { data: couriers } = useQuery({
    queryKey: ['active-couriers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('couriers')
        .select('id, name, code, is_active')
        .eq('is_active', true)
        .order('name');

      if (error) throw error;
      return data as Courier[];
    },
  });

  // Filter orders that can be shipped (pending/confirmed, no consignment yet)
  const shippableOrders = selectedOrders.filter(
    (order) => canShip(order.status) && !order.consignment_id
  );

  const alreadyShippedOrders = selectedOrders.filter(
    (order) => order.consignment_id
  );

  const ineligibleOrders = selectedOrders.filter(
    (order) => !canShip(order.status) && !order.consignment_id
  );


  const processOrders = async () => {
    if (!selectedCourier || shippableOrders.length === 0) return;

    const courier = couriers?.find((c) => c.id === selectedCourier);
    if (!courier) return;

    setIsProcessing(true);
    setResults([]);
    setCurrentIndex(0);

    const newResults: ShippingResult[] = [];

    for (let i = 0; i < shippableOrders.length; i++) {
      const order = shippableOrders[i];
      setCurrentIndex(i + 1);

      try {
        // Fetch order items for description
        const { data: orderItems } = await supabase
          .from('order_items')
          .select('product_name, size, quantity')
          .eq('order_id', order.id);

        const itemDescriptions = orderItems
          ?.map((item) => `${item.product_name} (Size: ${item.size}, Qty: ${item.quantity})`)
          .join(', ');

        await new Promise<void>((resolve, reject) => {
          createConsignment.mutate(
            {
              order_id: order.id,
              courier_code: courier.code,
              recipient_name: order.customer_name,
              recipient_phone: order.customer_phone,
              recipient_address: order.customer_address,
              amount_to_collect: Number(order.total),
              item_description: itemDescriptions || 'ChinaStoreBD Items',
              special_instruction: customerNote(order.notes) || undefined,
            },
            {
              onSuccess: (data) => {
                newResults.push({
                  orderId: order.id,
                  orderNumber: order.order_number,
                  success: true,
                  trackingCode: data.tracking_code,
                });
                resolve();
              },
              onError: (error) => {
                newResults.push({
                  orderId: order.id,
                  orderNumber: order.order_number,
                  success: false,
                  error: error.message,
                });
                resolve(); // Continue with next order even on error
              },
            }
          );
        });

        setResults([...newResults]);
      } catch (error) {
        newResults.push({
          orderId: order.id,
          orderNumber: order.order_number,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        setResults([...newResults]);
      }
    }

    setIsProcessing(false);
    queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
  };

  const handleClose = () => {
    if (!isProcessing) {
      setResults([]);
      setCurrentIndex(0);
      setSelectedCourier('');
      onOpenChange(false);
      if (results.length > 0) {
        onComplete();
      }
    }
  };

  const successCount = results.filter((r) => r.success).length;
  const failureCount = results.filter((r) => !r.success).length;
  const progress = shippableOrders.length > 0 
    ? (currentIndex / shippableOrders.length) * 100 
    : 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Bulk Ship Orders
          </DialogTitle>
        </DialogHeader>

        {!isProcessing && results.length === 0 ? (
          <>
            {/* Order Summary */}
            <div className="space-y-3">
              <div className="bg-muted/50 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm">Selected Orders</span>
                  <Badge variant="secondary">{selectedOrders.length}</Badge>
                </div>
                <div className="flex items-center justify-between text-green-600">
                  <span className="text-sm flex items-center gap-1.5">
                    <Package className="h-4 w-4" />
                    Ready to Ship
                  </span>
                  <Badge className="bg-green-100 text-green-700">{shippableOrders.length}</Badge>
                </div>
                {alreadyShippedOrders.length > 0 && (
                  <div className="flex items-center justify-between text-blue-600">
                    <span className="text-sm flex items-center gap-1.5">
                      <Truck className="h-4 w-4" />
                      Already Shipped
                    </span>
                    <Badge className="bg-blue-100 text-blue-700">{alreadyShippedOrders.length}</Badge>
                  </div>
                )}
                {ineligibleOrders.length > 0 && (
                  <div className="flex items-center justify-between text-orange-600">
                    <span className="text-sm flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4" />
                      Ineligible
                    </span>
                    <Badge className="bg-orange-100 text-orange-700">{ineligibleOrders.length}</Badge>
                  </div>
                )}
              </div>

              {shippableOrders.length > 0 ? (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Select Courier</label>
                  <Select value={selectedCourier} onValueChange={setSelectedCourier}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a courier service" />
                    </SelectTrigger>
                    <SelectContent className="bg-background border shadow-lg z-50">
                      {couriers?.map((courier) => (
                        <SelectItem key={courier.id} value={courier.id}>
                          {courier.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {couriers?.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No active couriers. Add couriers in Settings first.
                    </p>
                  )}
                </div>
              ) : (
                <div className="text-center py-4 text-muted-foreground">
                  <Package className="h-10 w-10 mx-auto mb-2 opacity-50" />
                  <p>No orders eligible for shipping</p>
                  <p className="text-sm">
                    Orders must be pending/confirmed and not already shipped
                  </p>
                </div>
              )}

              {/* Order List Preview */}
              {shippableOrders.length > 0 && (
                <ScrollArea className="h-40 border rounded-lg">
                  <div className="p-2 space-y-1">
                    {shippableOrders.map((order) => (
                      <div
                        key={order.id}
                        className="flex items-center justify-between py-1.5 px-2 text-sm rounded hover:bg-muted/50"
                      >
                        <span className="font-mono">{order.order_number}</span>
                        <span className="text-muted-foreground">{order.customer_name}</span>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                onClick={processOrders}
                disabled={!selectedCourier || shippableOrders.length === 0}
              >
                <Truck className="mr-2 h-4 w-4" />
                Ship {shippableOrders.length} Orders
              </Button>
            </DialogFooter>
          </>
        ) : isProcessing ? (
          /* Processing State */
          <div className="py-8 space-y-6">
            <div className="text-center">
              <Loader2 className="h-10 w-10 animate-spin mx-auto text-primary mb-4" />
              <p className="font-medium">Processing Orders...</p>
              <p className="text-sm text-muted-foreground">
                {currentIndex} of {shippableOrders.length}
              </p>
            </div>
            <Progress value={progress} className="h-2" />
            <ScrollArea className="h-40 border rounded-lg">
              <div className="p-2 space-y-1">
                {results.map((result) => (
                  <div
                    key={result.orderId}
                    className="flex items-center gap-2 py-1.5 px-2 text-sm"
                  >
                    {result.success ? (
                      <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-500 shrink-0" />
                    )}
                    <span className="font-mono">{result.orderNumber}</span>
                    {result.trackingCode && (
                      <span className="text-muted-foreground ml-auto">
                        {result.trackingCode}
                      </span>
                    )}
                    {result.error && (
                      <span className="text-destructive ml-auto text-xs truncate max-w-[150px]">
                        {result.error}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        ) : (
          /* Results State */
          <div className="py-4 space-y-4">
            <div className="text-center">
              {failureCount === 0 ? (
                <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-3" />
              ) : successCount === 0 ? (
                <XCircle className="h-12 w-12 text-red-500 mx-auto mb-3" />
              ) : (
                <AlertCircle className="h-12 w-12 text-orange-500 mx-auto mb-3" />
              )}
              <p className="font-medium text-lg">
                {failureCount === 0
                  ? 'All Orders Shipped!'
                  : successCount === 0
                  ? 'Shipping Failed'
                  : 'Partially Completed'}
              </p>
              <div className="flex items-center justify-center gap-4 mt-2">
                {successCount > 0 && (
                  <span className="text-sm text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="h-4 w-4" />
                    {successCount} succeeded
                  </span>
                )}
                {failureCount > 0 && (
                  <span className="text-sm text-red-600 flex items-center gap-1">
                    <XCircle className="h-4 w-4" />
                    {failureCount} failed
                  </span>
                )}
              </div>
            </div>

            <ScrollArea className="h-48 border rounded-lg">
              <div className="p-2 space-y-1">
                {results.map((result) => (
                  <div
                    key={result.orderId}
                    className={`flex items-center gap-2 py-2 px-3 text-sm rounded ${
                      result.success ? 'bg-green-50' : 'bg-red-50'
                    }`}
                  >
                    {result.success ? (
                      <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-500 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="font-mono">{result.orderNumber}</span>
                      {result.trackingCode && (
                        <p className="text-xs text-muted-foreground">
                          Tracking: {result.trackingCode}
                        </p>
                      )}
                      {result.error && (
                        <p className="text-xs text-destructive truncate">
                          {result.error}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>

            <DialogFooter>
              <Button onClick={handleClose}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BulkShippingModal;
