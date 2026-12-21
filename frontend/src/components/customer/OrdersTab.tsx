import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { format } from '@/lib/bdDate';
import {
  Search, Package, Truck, CheckCircle, Clock, XCircle,
  RotateCcw, ChevronDown, MapPin, ShoppingBag, RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';

interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  product_price: number;
  quantity: number;
  size: string;
  total: number;
  image_url?: string;
}

interface OrderWithItems {
  id: string;
  order_number: string;
  status: string;
  customer_name: string;
  customer_address: string;
  subtotal: number;
  shipping_cost: number;
  total: number;
  tracking_code: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
}

interface OrdersTabProps {
  orders: OrderWithItems[];
}

const statusFilters = ['all', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;

const statusColors: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  returned: 'bg-gray-100 text-gray-800',
  partial_delivered: 'bg-amber-100 text-amber-800',
};

const getStatusIcon = (status: string) => {
  switch (status) {
    case 'pending': return <Clock className="h-5 w-5 text-yellow-500" />;
    case 'confirmed': return <Package className="h-5 w-5 text-blue-500" />;
    case 'shipped': return <Truck className="h-5 w-5 text-purple-500" />;
    case 'delivered': return <CheckCircle className="h-5 w-5 text-green-500" />;
    case 'cancelled': return <XCircle className="h-5 w-5 text-red-500" />;
    case 'returned': return <RotateCcw className="h-5 w-5 text-gray-500" />;
    default: return <Clock className="h-5 w-5" />;
  }
};

const getStatusText = (status: string) => {
  const map: Record<string, string> = {
    pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped',
    delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned',
    partial_delivered: 'Partial Delivered',
  };
  return map[status] || status;
};

const OrdersTab = ({ orders }: OrdersTabProps) => {
  const { t } = useLanguage();
  const { addItem } = useCart();
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());

  const filteredOrders = orders.filter(order => {
    const matchesFilter = activeFilter === 'all' || order.status === activeFilter;
    const matchesSearch = !searchQuery || order.order_number.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const toggleOrderExpanded = (orderId: string) => {
    const newExpanded = new Set(expandedOrders);
    if (newExpanded.has(orderId)) newExpanded.delete(orderId);
    else newExpanded.add(orderId);
    setExpandedOrders(newExpanded);
  };

  const handleReorder = (order: OrderWithItems) => {
    order.items.forEach(item => {
      addItem({
        productId: item.product_id,
        productName: item.product_name,
        price: item.product_price,
        size: item.size,
        quantity: item.quantity,
        imageUrl: item.image_url,
      });
    });
    toast.success('Items added to cart!');
    navigate('/checkout');
  };

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by order number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {statusFilters.map(filter => (
            <Button
              key={filter}
              variant={activeFilter === filter ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveFilter(filter)}
              className="capitalize"
            >
              {filter === 'all' ? 'All' : getStatusText(filter)}
            </Button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="text-center py-12">
          <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground mb-4">No orders found</p>
          <Button asChild variant="outline">
            <Link to="/shop">Start Shopping</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => (
            <Card key={order.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-mono">{order.order_number}</CardTitle>
                  <Badge className={statusColors[order.status]}>
                    {getStatusText(order.status)}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                  {getStatusIcon(order.status)}
                  <div>
                    <p className="font-medium">{getStatusText(order.status)}</p>
                    <p className="text-sm text-muted-foreground">
                      {format(new Date(order.updated_at), 'PPp')}
                    </p>
                  </div>
                </div>

                <Collapsible
                  open={expandedOrders.has(order.id)}
                  onOpenChange={() => toggleOrderExpanded(order.id)}
                >
                  <CollapsibleTrigger asChild>
                    <Button variant="ghost" className="w-full justify-between p-0 h-auto hover:bg-transparent">
                      <span className="text-sm font-medium">
                        View Details
                        {order.items.length > 0 && (
                          <span className="text-muted-foreground ml-2">({order.items.length} items)</span>
                        )}
                      </span>
                      <ChevronDown className={`h-4 w-4 transition-transform ${expandedOrders.has(order.id) ? 'rotate-180' : ''}`} />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-4 space-y-4">
                    {order.items.length > 0 && (
                      <div className="space-y-3">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex gap-3 p-3 bg-muted/30 rounded-lg">
                            <div className="w-16 h-16 flex-shrink-0 rounded-md overflow-hidden bg-muted">
                              {item.image_url ? (
                                <img src={item.image_url} alt={item.product_name} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Package className="h-6 w-6 text-muted-foreground" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm truncate">{item.product_name}</p>
                              <p className="text-xs text-muted-foreground">Size: {item.size} | Qty: {item.quantity}</p>
                              <p className="text-sm font-medium mt-1">{t('common.taka')}{item.total}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <Separator />
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Order Date</span>
                        <span>{format(new Date(order.created_at), 'PP')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Subtotal</span>
                        <span>{t('common.taka')}{order.subtotal}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Shipping</span>
                        <span>{t('common.taka')}{order.shipping_cost}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between font-medium">
                        <span>Total</span>
                        <span className="text-primary">{t('common.taka')}{order.total}</span>
                      </div>
                    </div>
                    <div className="p-3 bg-muted/30 rounded-lg">
                      <div className="flex items-start gap-2">
                        <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm font-medium">Delivery Address</p>
                          <p className="text-sm text-muted-foreground mt-1">
                            {order.customer_name}<br />{order.customer_address}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {!expandedOrders.has(order.id) && (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Order Date</span>
                      <span>{format(new Date(order.created_at), 'PP')}</span>
                    </div>
                    <div className="flex justify-between font-medium">
                      <span>Total</span>
                      <span className="text-primary">{t('common.taka')}{order.total}</span>
                    </div>
                  </div>
                )}

                {order.tracking_code && (
                  <div className="p-3 bg-primary/5 rounded-lg">
                    <p className="text-sm font-medium">Tracking Code</p>
                    <p className="font-mono text-sm">{order.tracking_code}</p>
                  </div>
                )}

                {order.status === 'delivered' && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => handleReorder(order)}
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Reorder
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default OrdersTab;
