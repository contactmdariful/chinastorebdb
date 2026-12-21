import SEOHead from '@/components/common/SEOHead';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { getPublicOrigin } from '@/lib/utils';
import { 
  XCircle, 
  Loader2, 
  RefreshCw, 
  ShoppingBag, 
  MessageCircle, 
  HelpCircle,
  Copy,
  Check,
  AlertTriangle,
  ChevronRight
} from 'lucide-react';
import { toast } from 'sonner';

const PaymentCancel = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isProcessing, setIsProcessing] = useState(true);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const orderId = searchParams.get('order_id');
  // Came back from one of the Payment Gateways providers: the order was placed as Cash on Delivery and simply stays that way.
  const viaGateway = !!searchParams.get('provider');

  useEffect(() => {
    const markPaymentFailed = async () => {
      if (!orderId) {
        setIsProcessing(false);
        return;
      }

      try {
        // Get order number for display
        const { data: fetchedOrderNumber } = await (supabase as any).rpc('public_order_number', {
          _order_id: orderId,
        });

        if (fetchedOrderNumber) {
          setOrderNumber(fetchedOrderNumber as string);
        }

        // Get the base URL for retry link
        const baseUrl = getPublicOrigin();
        const retryUrl = `${baseUrl}/checkout`;

        // Call edge function to mark payment as failed and send SMS
        if (!viaGateway) await supabase.functions.invoke('uddoktapay', {
          body: {
            action: 'mark_failed',
            order_id: orderId,
            retry_url: retryUrl,
          },
        });
      } catch (error) {
        console.error('Error marking payment as failed:', error);
      } finally {
        setIsProcessing(false);
      }
    };

    markPaymentFailed();
  }, [orderId, viaGateway]);

  const handleCopyOrderNumber = () => {
    if (orderNumber) {
      navigator.clipboard.writeText(orderNumber);
      setCopied(true);
      toast.success('Copied!');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleWhatsAppContact = () => {
    const message = `My order number: ${orderNumber || 'N/A'}. I need help with payment issue.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
  };

  return (
    <Layout>
      <SEOHead title="Payment Cancelled - ChinaStoreBD" canonicalPath="/payment-cancel" noindex />
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-12">
        <div className="max-w-2xl mx-auto space-y-6">
          
          {/* Cancel Header */}
          <div className="text-center space-y-4">
            <div className="relative">
              <div className="w-20 h-20 mx-auto rounded-full bg-destructive/10 flex items-center justify-center animate-fade-in">
                {isProcessing ? (
                  <Loader2 className="h-10 w-10 text-destructive animate-spin" />
                ) : (
                  <XCircle className="h-10 w-10 text-destructive" />
                )}
              </div>
            </div>
            
            <div className="space-y-2 animate-fade-in" style={{ animationDelay: '0.3s', animationFillMode: 'backwards' }}>
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">
                Payment Cancelled
              </h1>
              <p className="text-muted-foreground">
                {viaGateway
                  ? 'আপনার অর্ডারটি গ্রহণ করা হয়েছে। অনলাইনে পেমেন্ট হয়নি, তাই আমরা কল করে নিশ্চিত করব; চাইলে ক্যাশ অন ডেলিভারিতে পেমেন্ট করতে পারবেন।'
                  : "Don't worry! You can try the payment again."}
              </p>
            </div>
          </div>

          {/* Order Info Card */}
          {orderNumber && (
            <Card className="overflow-hidden animate-fade-in border-destructive/20" style={{ animationDelay: '0.4s', animationFillMode: 'backwards' }}>
              <div className="bg-destructive/5 px-4 py-3 border-b">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    Order Number
                  </span>
                  <button 
                    onClick={handleCopyOrderNumber}
                    className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 transition-colors"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-xl font-bold text-foreground mt-1">{orderNumber}</p>
              </div>
              
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                    <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">
                      Order is pending
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Complete payment to confirm your order.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* What to do Section */}
          <Card className="animate-fade-in bg-muted/30" style={{ animationDelay: '0.5s', animationFillMode: 'backwards' }}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">
                  What to do now?
                </h3>
              </div>
              
              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    1
                  </div>
                  <p className="text-muted-foreground">
                    Click "Retry Payment" button to try payment again.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    2
                  </div>
                  <p className="text-muted-foreground">
                    An SMS with retry link has been sent to your phone.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    3
                  </div>
                  <p className="text-muted-foreground">
                    Contact us on WhatsApp if you face any issues.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="space-y-3 animate-fade-in" style={{ animationDelay: '0.6s', animationFillMode: 'backwards' }}>
            <Button 
              onClick={() => navigate('/checkout')} 
              disabled={isProcessing}
              className="w-full gap-2"
              size="lg"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Payment
              <ChevronRight className="h-4 w-4 ml-auto" />
            </Button>
            
            <div className="grid grid-cols-2 gap-3">
              <Button 
                variant="outline" 
                onClick={handleWhatsAppContact}
                disabled={isProcessing}
                className="gap-2"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </Button>
              <Button 
                variant="outline" 
                onClick={() => navigate('/shop')}
                disabled={isProcessing}
                className="gap-2"
              >
                <ShoppingBag className="h-4 w-4" />
                Go to Shop
              </Button>
            </div>
          </div>

          {/* Footer Note */}
          <p className="text-center text-xs text-muted-foreground animate-fade-in" style={{ animationDelay: '0.7s', animationFillMode: 'backwards' }}>
            If money was deducted, it will be refunded within 24 hours.
          </p>
        </div>
      </div>
    </Layout>
  );
};

export default PaymentCancel;
