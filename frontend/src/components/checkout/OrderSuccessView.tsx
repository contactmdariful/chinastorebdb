import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useLanguage } from '@/contexts/LanguageContext';
import { 
  Package, 
  Truck, 
  Phone, 
  MapPin, 
  ShoppingBag,
  Copy,
  Check,
  MessageCircle,
  Clock,
  ChevronRight,
  FileText
} from 'lucide-react';
import AnimatedCheckmark from '@/components/common/AnimatedCheckmark';
import Confetti from '@/components/common/Confetti';
import { useState } from 'react';
import { toast } from 'sonner';
import { getPublicOrigin } from '@/lib/utils';
import AfterOrderOffer, { type AddedToOrder } from './AfterOrderOffer';

interface OrderItem {
  productId?: string;
  productName: string;
  size: string;
  quantity: number;
  price: number;
}

interface OrderSuccessViewProps {
  orderNumber: string;
  orderId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  items?: OrderItem[];
  subtotal?: number;
  shippingCost?: number;
  total?: number;
  shippingZone?: 'inside_dhaka' | 'outside_dhaka';
}

const OrderSuccessView = ({
  orderNumber,
  orderId,
  customerName,
  customerPhone,
  customerAddress,
  items: initialItems = [],
  subtotal: initialSubtotal = 0,
  shippingCost = 0,
  total: initialTotal = 0,
  shippingZone = 'inside_dhaka'
}: OrderSuccessViewProps) => {
  // Products added from the "একই ডেলিভারিতে" offer change what this page shows.
  const [extra, setExtra] = useState<{ items: OrderItem[]; subtotal: number; total: number } | null>(null);
  const items = extra ? [...initialItems, ...extra.items] : initialItems;
  const subtotal = extra?.subtotal ?? initialSubtotal;
  const total = extra?.total ?? initialTotal;
  const onAdded = (r: AddedToOrder) => setExtra((x) => ({
    items: [...(x?.items || []), { productName: r.productName, size: '', quantity: 1, price: r.unitPrice }],
    subtotal: r.subtotal, total: r.total,
  }));
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  const estimatedDelivery = shippingZone === 'inside_dhaka' ? '১-২ দিন' : '২-৪ দিন';

  const handleCopyOrderNumber = () => {
    navigator.clipboard.writeText(orderNumber);
    setCopied(true);
    toast.success('কপি হয়েছে!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsAppShare = () => {
    const message = `আমার অর্ডার নম্বর: ${orderNumber}। আমার অর্ডার সম্পর্কে জানতে চাই।`;
    window.location.assign(`https://wa.me/?text=${encodeURIComponent(message)}`); // no pop-ups in in-app browsers
  };

  return (
    <>
      <Confetti duration={5000} pieceCount={80} />
      
      <div className="container mx-auto px-4 py-6 md:py-12">
        <div className="max-w-2xl mx-auto space-y-6">
          
          {/* Success Header */}
          <div className="text-center space-y-4">
            <AnimatedCheckmark size="lg" />
            
            <div className="space-y-2 animate-fade-in" style={{ animationDelay: '0.5s', animationFillMode: 'backwards' }}>
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">
                অর্ডার সফলভাবে গৃহীত হয়েছে!
              </h1>
              <p className="text-muted-foreground">
                আমরা আপনার অর্ডার পেয়েছি। শীঘ্রই প্রসেস করা হবে।
              </p>
            </div>
          </div>

          {/* Order Number Card */}
          <Card className="overflow-hidden animate-fade-in border-primary/20" style={{ animationDelay: '0.6s', animationFillMode: 'backwards' }}>
            <div className="bg-primary/5 px-4 py-3 border-b">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">অর্ডার নম্বর</span>
                <button 
                  onClick={handleCopyOrderNumber}
                  className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'কপি হয়েছে' : 'কপি'}
                </button>
              </div>
              <p className="text-xl font-bold text-primary mt-1">{orderNumber}</p>
            </div>
            
            {/* Estimated Delivery */}
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                  <Truck className="h-5 w-5 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">আনুমানিক ডেলিভারি</p>
                  <p className="font-semibold">{estimatedDelivery}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Order Summary */}
          {items.length > 0 && (
            <Card className="animate-fade-in" style={{ animationDelay: '0.7s', animationFillMode: 'backwards' }}>
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-5 w-5 text-primary" />
                  <h3 className="font-semibold">অর্ডার সারাংশ</h3>
                </div>
                
                <div className="space-y-3">
                  {items.map((item, index) => (
                    <div key={index} className="flex justify-between items-start text-sm">
                      <div className="flex-1">
                        <p className="font-medium line-clamp-1">{item.productName}</p>
                        <p className="text-muted-foreground text-xs">
                          {item.size ? `সাইজ: ${item.size} × ` : '× '}{item.quantity}
                        </p>
                      </div>
                      <p className="font-medium shrink-0">৳{(item.price * item.quantity).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                
                <Separator />
                
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>সাবটোটাল</span>
                    <span>৳{subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>ডেলিভারি চার্জ</span>
                    <span>৳{shippingCost.toLocaleString()}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between font-semibold text-base">
                    <span>মোট</span>
                    <span className="text-primary">৳{total.toLocaleString()}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {orderId && (
            <AfterOrderOffer orderId={orderId} onAdded={onAdded}
              productIds={initialItems.map((i) => i.productId).filter((id): id is string => !!id)} />
          )}

          {/* Delivery Information */}
          {(customerName || customerPhone || customerAddress) && (
            <Card className="animate-fade-in" style={{ animationDelay: '0.8s', animationFillMode: 'backwards' }}>
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-primary" />
                  <h3 className="font-semibold">ডেলিভারি তথ্য</h3>
                </div>
                
                <div className="space-y-3 text-sm">
                  {customerName && (
                    <div className="flex items-start gap-3">
                      <Package className="h-4 w-4 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-muted-foreground text-xs">নাম</p>
                        <p className="font-medium">{customerName}</p>
                      </div>
                    </div>
                  )}
                  {customerPhone && (
                    <div className="flex items-start gap-3">
                      <Phone className="h-4 w-4 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-muted-foreground text-xs">ফোন</p>
                        <p className="font-medium">{customerPhone}</p>
                      </div>
                    </div>
                  )}
                  {customerAddress && (
                    <div className="flex items-start gap-3">
                      <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-muted-foreground text-xs">ঠিকানা</p>
                        <p className="font-medium">{customerAddress}</p>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* What's Next Section */}
          <Card className="animate-fade-in bg-muted/30" style={{ animationDelay: '0.9s', animationFillMode: 'backwards' }}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">এরপর কী হবে?</h3>
              </div>
              
              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    ১
                  </div>
                  <p className="text-muted-foreground">
                    আমাদের টিম শীঘ্রই আপনাকে কল করে অর্ডার নিশ্চিত করবে।
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    ২
                  </div>
                  <p className="text-muted-foreground">
                    নিশ্চিত হওয়ার পর কুরিয়ারে হস্তান্তর করা হবে।
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    ৩
                  </div>
                  <p className="text-muted-foreground">
                    পণ্য হাতে পেয়ে টাকা দিন।
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="space-y-3 animate-fade-in" style={{ animationDelay: '1s', animationFillMode: 'backwards' }}>
            <Button 
              onClick={() => navigate(`/track-order?order=${encodeURIComponent(orderNumber)}`)} 
              className="w-full gap-2"
              size="lg"
            >
              <Truck className="h-4 w-4" />
              অর্ডার ট্র্যাক করুন
              <ChevronRight className="h-4 w-4 ml-auto" />
            </Button>
            
            <Button
              variant="outline"
              onClick={() => window.location.assign(`${getPublicOrigin()}/invoice/${encodeURIComponent(orderNumber)}${orderId ? `?k=${encodeURIComponent(orderId)}` : ''}`)}
              className="w-full gap-2"
            >
              <FileText className="h-4 w-4" />
              ইনভয়েস দেখুন / ডাউনলোড করুন
            </Button>

            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                onClick={handleWhatsAppShare}
                className="gap-2"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/shop')}
                className="gap-2"
              >
                <ShoppingBag className="h-4 w-4" />
                শপিং চালিয়ে যান
              </Button>
            </div>
          </div>

          {/* Footer Note */}
          <p className="text-center text-xs text-muted-foreground animate-fade-in" style={{ animationDelay: '1.1s', animationFillMode: 'backwards' }}>
            যেকোনো প্রশ্নে যোগাযোগ করুন।
          </p>
        </div>
      </div>
    </>
  );
};

export default OrderSuccessView;
