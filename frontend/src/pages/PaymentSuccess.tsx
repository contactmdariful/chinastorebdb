import SEOHead from '@/components/common/SEOHead';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { 
  CreditCard, 
  Loader2, 
  Truck, 
  Copy, 
  Check, 
  MessageCircle, 
  ShoppingBag, 
  Clock, 
  ChevronRight,
  CheckCircle
} from 'lucide-react';
import AnimatedCheckmark from '@/components/common/AnimatedCheckmark';
import Confetti from '@/components/common/Confetti';
import { toast } from 'sonner';

const PaymentSuccess = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isVerifying, setIsVerifying] = useState(true);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [copied, setCopied] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<number | null>(null);

  const invoiceId = searchParams.get('invoice_id');
  const gatewayOrderId = searchParams.get('order_id'); // set when the customer comes back from a Payment Gateways provider

  useEffect(() => {
    const verifyPayment = async () => {
      if (!invoiceId && gatewayOrderId) {
        try {
          const { data } = await supabase.functions.invoke('payment-gateway', { body: { action: 'status', order_id: gatewayOrderId } });
          if (!data?.paid) throw new Error('not paid');
          if (data.order_number) setOrderNumber(data.order_number);
          if (data.amount) setPaymentAmount(data.amount);
          setShowConfetti(true);
        } catch {
          setError('Error verifying payment');
        } finally {
          setIsVerifying(false);
        }
        return;
      }
      if (!invoiceId) {
        setIsVerifying(false);
        setShowConfetti(true);
        return;
      }

      try {
        const { data, error: verifyError } = await supabase.functions.invoke('uddoktapay', {
          body: { action: 'verify', invoice_id: invoiceId },
        });

        if (verifyError) throw verifyError;
        if (!data?.success) {
          throw new Error(data?.message || 'Payment verification failed');
        }

        if (data?.order_number) {
          setOrderNumber(data.order_number);
        }
        if (data?.amount) {
          setPaymentAmount(data.amount);
        }
        setShowConfetti(true);
      } catch (err) {
        console.error('Payment verification error:', err);
        setError('Error verifying payment');
      } finally {
        setIsVerifying(false);
      }
    };

    verifyPayment();
  }, [invoiceId, gatewayOrderId]);

  const handleCopyOrderNumber = () => {
    if (orderNumber) {
      navigator.clipboard.writeText(orderNumber);
      setCopied(true);
      toast.success('Copied!');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleWhatsAppShare = () => {
    const message = `My order number: ${orderNumber || invoiceId}. Payment completed.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
  };

  if (isVerifying) {
    return (
      <Layout>
      <SEOHead title="Payment Success - ChinaStoreBD" canonicalPath="/payment-success" noindex />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <Loader2 className="h-12 w-12 mx-auto animate-spin text-primary mb-4" />
          <p className="text-muted-foreground">Verifying payment...</p>
        </div>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <div className="max-w-md mx-auto space-y-6">
            <div className="w-20 h-20 mx-auto rounded-full bg-destructive/20 flex items-center justify-center">
              <span className="text-4xl">❌</span>
            </div>
            <h1 className="text-2xl font-bold">{error}</h1>
            <Button onClick={() => navigate('/shop')}>
              Return to Shop
            </Button>
          </div>
        </div>
      </Layout>
    );
  }

  const estimatedDelivery = '2-4 days';

  return (
    <Layout>
      {showConfetti && <Confetti duration={5000} pieceCount={80} />}
      
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-12">
        <div className="max-w-2xl mx-auto space-y-6">
          
          {/* Success Header */}
          <div className="text-center space-y-4">
            <AnimatedCheckmark size="lg" />
            
            <div className="space-y-2 animate-fade-in" style={{ animationDelay: '0.5s', animationFillMode: 'backwards' }}>
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">
                Payment Successful!
              </h1>
              <p className="text-muted-foreground">
                Your payment was successful. Your order is being processed.
              </p>
            </div>
          </div>

          {/* Order Number Card */}
          {(orderNumber || invoiceId) && (
            <Card className="overflow-hidden animate-fade-in border-primary/20" style={{ animationDelay: '0.6s', animationFillMode: 'backwards' }}>
              <div className="bg-primary/5 px-4 py-3 border-b">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    Order Number
                  </span>
                  {orderNumber && (
                    <button 
                      onClick={handleCopyOrderNumber}
                      className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 transition-colors"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
                <p className="text-xl font-bold text-primary mt-1">{orderNumber || 'Processing...'}</p>
              </div>
              
              {/* Estimated Delivery */}
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                    <Truck className="h-5 w-5 text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">
                      Estimated Delivery
                    </p>
                    <p className="font-semibold">{estimatedDelivery}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Payment Info Card */}
          <Card className="animate-fade-in" style={{ animationDelay: '0.7s', animationFillMode: 'backwards' }}>
            <CardContent className="p-4 space-y-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">
                  Payment Information
                </h3>
              </div>
              
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Status
                  </span>
                  <span className="flex items-center gap-1.5 text-green-600 font-medium">
                    <CheckCircle className="h-4 w-4" />
                    Successful
                  </span>
                </div>
                
                {paymentAmount && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Amount Paid
                    </span>
                    <span className="font-semibold text-primary">৳{paymentAmount.toLocaleString()}</span>
                  </div>
                )}
                
                {invoiceId && (
                  <>
                    <Separator />
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Transaction ID
                      </span>
                      <span className="font-mono text-xs bg-muted px-2 py-1 rounded">{invoiceId}</span>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* What's Next Section */}
          <Card className="animate-fade-in bg-muted/30" style={{ animationDelay: '0.8s', animationFillMode: 'backwards' }}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-primary" />
                <h3 className="font-semibold">
                  What happens next?
                </h3>
              </div>
              
              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    1
                  </div>
                  <p className="text-muted-foreground">
                    Your order is confirmed and packing will begin.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    2
                  </div>
                  <p className="text-muted-foreground">
                    Your order will be handed over to courier shortly.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-xs font-bold text-primary">
                    3
                  </div>
                  <p className="text-muted-foreground">
                    You will be notified via SMS when delivered.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="space-y-3 animate-fade-in" style={{ animationDelay: '0.9s', animationFillMode: 'backwards' }}>
            <Button 
              onClick={() => navigate(orderNumber ? `/track-order?order=${encodeURIComponent(orderNumber)}` : '/track-order')} 
              className="w-full gap-2"
              size="lg"
            >
              <Truck className="h-4 w-4" />
              Track Your Order
              <ChevronRight className="h-4 w-4 ml-auto" />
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
                Continue
              </Button>
            </div>
          </div>

          {/* Footer Note */}
          <p className="text-center text-xs text-muted-foreground animate-fade-in" style={{ animationDelay: '1s', animationFillMode: 'backwards' }}>
            Contact us for any questions.
          </p>
        </div>
      </div>
    </Layout>
  );
};

export default PaymentSuccess;
