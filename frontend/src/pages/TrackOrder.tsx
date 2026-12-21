import SEOHead from '@/components/common/SEOHead';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import { Order } from '@/types/database';
import { format } from '@/lib/bdDate';
import { Search, Package, Truck, CheckCircle, Clock, XCircle, RotateCcw, Loader2, ChevronDown, MapPin, Phone, Hash } from 'lucide-react';
import OrderStatusTimeline from '@/components/order/OrderStatusTimeline';

const phoneRegex = /^(?:\+?880|0)?1[3-9]\d{8}$/;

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

interface OrderWithItems extends Order {
  items: OrderItem[];
}

const TrackOrder = () => {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [searchOrderNumber, setSearchOrderNumber] = useState('');
  const [error, setError] = useState('');
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState('phone');

  // Pre-fill and auto-search from URL params
  useEffect(() => {
    const orderParam = searchParams.get('order') || searchParams.get('id');
    if (orderParam) {
      setOrderNumber(orderParam);
      setSearchOrderNumber(orderParam);
      setActiveTab('order_id');
    }
  }, [searchParams]);


  const { data: orders, isLoading } = useQuery({
    queryKey: ['track-orders', searchPhone, searchOrderNumber],
    queryFn: async (): Promise<OrderWithItems[]> => {
      if (!searchPhone && !searchOrderNumber) return [];

      const body: Record<string, string> = {};
      if (searchOrderNumber) {
        body.order_number = searchOrderNumber;
      } else {
        body.phone = searchPhone;
      }

      const { data, error: fnError } = await supabase.functions.invoke('track-order', {
        body,
      });

      if (fnError) throw fnError;
      return data?.orders || [];
    },
    enabled: !!searchPhone || !!searchOrderNumber,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const handlePhoneSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSearchOrderNumber('');
    
    if (!phone.trim()) {
      setError('Please enter mobile number');
      return;
    }
    
    if (!phoneRegex.test(phone)) {
      setError('Please enter a valid Bangladesh mobile number');
      return;
    }
    
    setSearchPhone(phone);
    setExpandedOrders(new Set());
  };

  const handleOrderNumberSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSearchPhone('');
    
    if (!orderNumber.trim()) {
      setError('Please enter Order ID');
      return;
    }
    
    setSearchOrderNumber(orderNumber.trim());
    setExpandedOrders(new Set());
  };

  const toggleOrderExpanded = (orderId: string) => {
    const newExpanded = new Set(expandedOrders);
    if (newExpanded.has(orderId)) {
      newExpanded.delete(orderId);
    } else {
      newExpanded.add(orderId);
    }
    setExpandedOrders(newExpanded);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="h-5 w-5 text-yellow-500" />;
      case 'confirmed':
        return <Package className="h-5 w-5 text-blue-500" />;
      case 'shipped':
        return <Truck className="h-5 w-5 text-purple-500" />;
      case 'delivered':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'cancelled':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'returned':
        return <RotateCcw className="h-5 w-5 text-gray-500" />;
      default:
        return <Clock className="h-5 w-5" />;
    }
  };

  const getStatusText = (status: string) => {
    const statusMap: Record<string, string> = {
      pending: 'Pending',
      confirmed: 'Confirmed',
      shipped: 'Shipped',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
      returned: 'Returned',
      partial_delivered: 'Partial Delivered',
    };
    return statusMap[status] || status;
  };

  const statusColors: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-blue-100 text-blue-800',
    shipped: 'bg-purple-100 text-purple-800',
    delivered: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
    returned: 'bg-gray-100 text-gray-800',
    partial_delivered: 'bg-amber-100 text-amber-800',
  };

  const hasSearched = !!searchPhone || !!searchOrderNumber;

  return (
    <Layout>
      <SEOHead title="Track Order - ChinaStoreBD" canonicalPath="/track-order" noindex />
      <div className="page-header-minimal">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-2xl">
          <h1 className="font-bold text-foreground">Track Your Order</h1>
          <p className="text-muted-foreground mt-1">Enter your mobile number or Order ID to check order status</p>
        </div>
      </div>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-2xl mx-auto">

          {/* Search Tabs */}
          <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); setError(''); }} className="mb-8">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="phone" className="flex items-center gap-2">
                <Phone className="h-4 w-4" />
                Mobile Number
              </TabsTrigger>
              <TabsTrigger value="order_id" className="flex items-center gap-2">
                <Hash className="h-4 w-4" />
                Order ID
              </TabsTrigger>
            </TabsList>

            <TabsContent value="phone">
              <form onSubmit={handlePhoneSearch} className="flex gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="tel"
                    placeholder="01XXXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Button type="submit" disabled={isLoading}>
                  {isLoading && activeTab === 'phone' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Search'
                  )}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="order_id">
              <form onSubmit={handleOrderNumberSearch} className="flex gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="ZB-000123"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Button type="submit" disabled={isLoading}>
                  {isLoading && activeTab === 'order_id' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Search'
                  )}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          {error && (
            <p className="text-sm text-destructive mb-4 -mt-4">{error}</p>
          )}

          {/* Results */}
          {hasSearched && (
            <div className="space-y-4">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : orders && orders.length > 0 ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Found {orders.length} order(s)
                  </p>
                  {orders.map((order) => (
                    <Card key={order.id}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-lg font-mono">
                            {order.order_number}
                          </CardTitle>
                          <Badge className={statusColors[order.status]}>
                            {getStatusText(order.status)}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        {/* Status Timeline */}
                        <OrderStatusTimeline
                          status={order.status}
                          updatedAt={order.updated_at}
                          shippingZone={order.shipping_zone}
                        />

                        {/* Collapsible Order Details */}
                        <Collapsible
                          open={expandedOrders.has(order.id)}
                          onOpenChange={() => toggleOrderExpanded(order.id)}
                        >
                          <CollapsibleTrigger asChild>
                            <Button variant="ghost" className="w-full justify-between p-0 h-auto hover:bg-transparent">
                              <span className="text-sm font-medium">
                                View Order Details
                                {order.items.length > 0 && (
                                  <span className="text-muted-foreground ml-2">
                                    ({order.items.length} items)
                                  </span>
                                )}
                              </span>
                              <ChevronDown className={`h-4 w-4 transition-transform ${expandedOrders.has(order.id) ? 'rotate-180' : ''}`} />
                            </Button>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="pt-4 space-y-4">
                            {/* Order Items with Images */}
                            {order.items.length > 0 && (
                              <div className="space-y-3">
                                <p className="text-sm font-medium text-muted-foreground">
                                  Order Items
                                </p>
                                {order.items.map((item) => (
                                  <div key={item.id} className="flex gap-3 p-3 bg-muted/30 rounded-lg">
                                    <div className="w-16 h-16 flex-shrink-0 rounded-md overflow-hidden bg-muted">
                                      {item.image_url ? (
                                        <img
                                          src={item.image_url}
                                          alt={item.product_name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                          <Package className="h-6 w-6 text-muted-foreground" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <p className="font-medium text-sm truncate">{item.product_name}</p>
                                      <p className="text-xs text-muted-foreground">
                                        Size: {item.size} | Qty: {item.quantity}
                                      </p>
                                      <p className="text-sm font-medium mt-1">{t('common.taka')}{item.total}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            <Separator />

                            {/* Order Summary */}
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

                            {/* Delivery Address */}
                            <div className="p-3 bg-muted/30 rounded-lg">
                              <div className="flex items-start gap-2">
                                <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                                <div>
                                  <p className="text-sm font-medium">Delivery Address</p>
                                  <p className="text-sm text-muted-foreground mt-1">
                                    {order.customer_name}<br />
                                    {order.customer_address}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </CollapsibleContent>
                        </Collapsible>

                        {/* Always Visible Summary */}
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

                        {/* Tracking Info */}
                        {order.tracking_code && (
                          <div className="p-3 bg-primary/5 rounded-lg">
                            <p className="text-sm font-medium">Tracking Code</p>
                            <p className="font-mono text-sm">{order.tracking_code}</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </>
              ) : (
                <div className="text-center py-12">
                  <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    No orders found
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default TrackOrder;
