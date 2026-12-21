import { useCheckoutDraftCapture } from '@/hooks/useCheckoutDraftCapture';
import { useReturningPrefill } from '@/hooks/useReturningPrefill';
import DistrictPicker from '@/components/checkout/DistrictPicker';
import { withDistrict, zoneForDistrict } from '@/lib/bdDistricts';
import { unitPrice } from '@/lib/quantityTiers';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { useShippingRates } from '@/hooks/useSettings';
import { supabase } from '@/integrations/supabase/client';
import { ShippingZone } from '@/types/database';
import { toast } from 'sonner';
import { trackMetaEvent } from '@/lib/metaPixel';
import { trackAd, cartAdItems } from '@/lib/trackingHub';
import { claimCheckoutEvent, checkoutSignature } from '@/lib/metaCheckoutSession';
import { getDeviceId } from '@/lib/deviceId';
import { getPublicOrigin } from '@/lib/utils';
import { CheckCircle, Package, AlertTriangle, Loader2, Bug, X, Info, ShieldAlert, Phone } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

import { useDuplicateOrderCheck } from '@/hooks/useDuplicateOrderCheck';
import DuplicateOrderWarning from '@/components/checkout/DuplicateOrderWarning';
import OrderLimitModal from '@/components/checkout/OrderLimitModal';
import CheckoutStepper, { CheckoutStep } from '@/components/checkout/CheckoutStepper';
import OrderSuccessView from '@/components/checkout/OrderSuccessView';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import CheckoutLineItems from '@/components/checkout/CheckoutLineItems';
import { clearOrderRequestId, submitStorefrontOrder, type OrderSubmissionResult } from '@/services/orderSubmission';
import { warmCheckout } from '@/lib/checkoutWarmup';
import CheckoutSubmitProgress from '@/components/checkout/CheckoutSubmitProgress';
import { useCartFreeShipping } from '@/hooks/useCartFreeShipping';

import {
  checkoutErrorMessage,
  checkoutSchema,
  DEFAULT_SHIPPING_ZONE,
  resolveShippingZone,
  classifyCheckoutError,
  describeInvalidFields,
  isValidCheckoutPhone,
  normalizeCheckoutPhone,
  orderedInvalidFields,
  type CheckoutFormData,
} from '@/lib/checkoutValidation';
import type { FieldErrors } from 'react-hook-form';

const trackCheckoutSubmit = (properties: Record<string, unknown>) => {
  window.__lovableEvents?.track?.('project.checkout_submit', { surface: 'page', ...properties });
};

interface SuccessOrderData {
  orderNumber: string;
  orderId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: Array<{
    productName: string;
    size: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
  shippingCost: number;
  total: number;
  shippingZone: 'inside_dhaka' | 'outside_dhaka';
}

// Checkout draft persistence
const CHECKOUT_DRAFT_KEY = 'mf_checkout_draft_v1';
const CHECKOUT_DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours, then the unfinished form is forgotten (cleared at once after an order)

interface CheckoutDraft {
  v: 1;
  updatedAt: number;
  data: {
    name: string;
    phone: string;
    address: string;
    notes?: string;
    shippingZone: ShippingZone | null;
  };
}

const loadCheckoutDraft = (): CheckoutDraft['data'] | null => {
  try {
    const stored = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!stored) return null;
    
    const parsed: CheckoutDraft = JSON.parse(stored);
    
    // Validate structure
    if (parsed.v !== 1 || typeof parsed.updatedAt !== 'number' || !parsed.data) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    
    // Check TTL
    if (Date.now() - parsed.updatedAt > CHECKOUT_DRAFT_TTL_MS) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    
    return parsed.data;
  } catch {
    // Silent fallback for corrupted data
    try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
    return null;
  }
};

const saveCheckoutDraft = (data: CheckoutDraft['data']): void => {
  try {
    // Only save if at least one field has value
    const hasContent = data.name || data.phone || data.address || data.notes;
    if (!hasContent) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return;
    }
    
    const draft: CheckoutDraft = {
      v: 1,
      updatedAt: Date.now(),
      data,
    };
    localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Silent fallback
  }
};

export const clearCheckoutDraft = (): void => {
  try {
    localStorage.removeItem(CHECKOUT_DRAFT_KEY);
  } catch {
    // Silent fallback
  }
};

import PaymentMethodPicker from '@/components/checkout/PaymentMethodPicker';
import { startOnlinePayment } from '@/lib/onlinePayment';

const Checkout = () => {
  const [initiateCheckoutFired, setInitiateCheckoutFired] = useState(false);
  const [shippingZone, setShippingZone] = useState<ShippingZone | null>(DEFAULT_SHIPPING_ZONE);
  const [shippingZoneError, setShippingZoneError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<SuccessOrderData | null>(null);
  const [payMethod, setPayMethod] = useState('cod');
  const [district, setDistrict] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [orderBlockError, setOrderBlockError] = useState<{ code: string; message: string; earliest_retry_at?: string; time_window_hours?: number; max_orders?: number } | null>(null);
  const [showOrderLimitModal, setShowOrderLimitModal] = useState(false);
  
  // Stepper state
  const [currentStep, setCurrentStep] = useState<CheckoutStep>('info');
  const [completedSteps, setCompletedSteps] = useState<CheckoutStep[]>([]);
  const [stepLoading, setStepLoading] = useState(false);
  
  // Debug panel state (only for admins)
  const [debugResponse, setDebugResponse] = useState<any>(null);
  const [debugError, setDebugError] = useState<any>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  
  // Ref to track if initial restore happened
  const hasRestoredRef = useRef(false);

  // Instant-lock refs/state for the submit button (prevents double-submit and
  // gives immediate visual feedback before RHF's validation resolves).
  const submitLockRef = useRef(false);
  const [uiLocked, setUiLocked] = useState(false);
  const releaseSubmitLock = () => {
    submitLockRef.current = false;
    setUiLocked(false);
  };
  
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { items, clearCart, getCartTotal } = useCart();
  const { isAdmin, user, isCustomer } = useAuth();
  const { data: shippingRates } = useShippingRates();

  const form = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      phone: '',
      address: '',
      notes: '',
    },
  });

  const watchPhone = form.watch('phone');
  const { duplicateProducts } = useDuplicateOrderCheck(watchPhone, items);



  // Restore draft on mount OR auto-fill from customer profile (only once)
  useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    
    const draft = loadCheckoutDraft();
    if (draft) {
      form.reset({
        name: draft.name || '',
        phone: draft.phone || '',
        address: draft.address || '',
        notes: draft.notes || '',
      });
      if (draft.shippingZone) {
        setShippingZone(draft.shippingZone);
      }
      setDraftRestored(true);
    } else if (user && isCustomer) {
      // Auto-fill from customer profile
      supabase.functions.invoke('customer-auth', {
        body: { action: 'get-profile' },
      }).then(({ data }) => {
        if (data?.profile) {
          const p = data.profile;
          form.reset({
            name: p.name || '',
            phone: p.phone || '',
            address: [p.address, p.area, p.city].filter(Boolean).join(', ') || '',
            notes: '',
          });
          setDraftRestored(true);
        }
      }).catch(() => {});
    }
  }, [form, user, isCustomer]);

  const phoneValue = form.watch('phone');
  // A returning customer's last delivery details, filled in when they type their number (same browser only).
  const prefilled = useReturningPrefill(form, phoneValue, true, (d) => { setDistrict(d); setShippingZone(zoneForDistrict(d)); setShippingZoneError(false); });

  // Calculate costs
  const freeShipping = useCartFreeShipping(items.map((i) => i.productId));
  const shippingCost = freeShipping ? 0 : shippingZone
    ? (shippingRates?.[shippingZone] ?? (shippingZone === 'inside_dhaka' ? 80 : 130))
    : 0;
  const subtotal = getCartTotal();
  const total = subtotal + shippingCost;

  // Track step based on form state - MUST be before early returns
  const watchedName = form.watch('name');
  const watchedAddress = form.watch('address');
  const watchedNotes = form.watch('notes');

  const draftCapture = useCheckoutDraftCapture({ phone: phoneValue, name: watchedName,
    address: watchedAddress, shippingZone, items }, !orderSuccess && items.length > 0, isSubmitting);

  // Auto-save draft (debounced)
  useEffect(() => {
    // Skip saving during initial restore to avoid overwriting with empty values
    if (!hasRestoredRef.current) return;
    
    const debounce = setTimeout(() => {
      saveCheckoutDraft({
        name: watchedName || '',
        phone: phoneValue || '',
        address: watchedAddress || '',
        notes: watchedNotes || '',
        shippingZone,
      });

    }, 800);
    
    return () => clearTimeout(debounce);
  }, [watchedName, phoneValue, watchedAddress, watchedNotes, shippingZone, items]);

  useEffect(() => {
    // Update current step based on form completion
    const { name, phone, address } = form.getValues();
    const isInfoComplete = name.trim().length >= 2 && isValidCheckoutPhone(phone) && address.trim().length >= 10;
    const isShippingSelected = !!shippingZone;
    
    if (isInfoComplete && isShippingSelected && !completedSteps.includes('shipping')) {
      setCompletedSteps(['info', 'shipping'] as CheckoutStep[]);
      setCurrentStep('payment');
    } else if (isInfoComplete && !completedSteps.includes('info')) {
      setCompletedSteps(['info'] as CheckoutStep[]);
      setCurrentStep('shipping');
    }
  }, [watchedName, watchedAddress, phoneValue, shippingZone, completedSteps]);

  const formCompleteFiredRef = useRef(false);
  const checkoutEventId = useRef(crypto.randomUUID());
  // Get the order server ready while the customer fills the form.
  useEffect(() => { warmCheckout(); }, []);

  // Update step when submitting
  useEffect(() => {
    if (isSubmitting) {
      setStepLoading(true);
      setCurrentStep('confirm');
      setCompletedSteps(['info', 'shipping', 'payment'] as CheckoutStep[]);
    } else {
      setStepLoading(false);
    }
  }, [isSubmitting]);

  // Fire InitiateCheckout event once
  useEffect(() => {
    if (items.length > 0 && !initiateCheckoutFired) {
      setInitiateCheckoutFired(true);
      const icId=claimCheckoutEvent(checkoutSignature(items),'ic'); if(icId) void trackMetaEvent('InitiateCheckout', {
        content_ids: items.map(i => i.productId),
        content_type: 'product',
        value: getCartTotal(),
        currency: 'BDT',
        num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      }, {eventId:icId});
      if(icId) trackAd('begin_checkout',{value:getCartTotal(),items:cartAdItems(items)});


    }
  }, [items, initiateCheckoutFired, getCartTotal]);

  // Scroll to top when order success view appears (no route change, so ScrollToTop won't fire)
  useEffect(() => {
    if (orderSuccess) {
      window.scrollTo(0, 0);
      const main = document.querySelector('main');
      if (main) main.scrollTo(0, 0);
    }
  }, [orderSuccess]);

  if (orderSuccess) {
    return (
      <Layout>
        <OrderSuccessView
          orderNumber={orderSuccess.orderNumber}
          orderId={orderSuccess.orderId}
          customerName={orderSuccess.customerName}
          customerPhone={orderSuccess.customerPhone}
          customerAddress={orderSuccess.customerAddress}
          items={orderSuccess.items}
          subtotal={orderSuccess.subtotal}
          shippingCost={orderSuccess.shippingCost}
          total={orderSuccess.total}
          shippingZone={orderSuccess.shippingZone}
        />
      </Layout>
    );
  }

  if (items.length === 0) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-16">
          <div className="max-w-lg mx-auto">
            {/* Empty Cart Card */}
            <div className="bg-card rounded-2xl border shadow-lg overflow-hidden">
              {/* Header */}
              <div className="bg-muted/50 p-6 text-center border-b">
                <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
                  <Package className="h-10 w-10 text-muted-foreground" />
                </div>
                <h1 className="text-2xl font-bold">আপনার কার্ট খালি!</h1>
                <p className="text-muted-foreground mt-2">
                  এখনো কোনো পণ্য যোগ করেননি
                </p>
              </div>

              {/* Content */}
              <div className="p-6 space-y-6">
                {/* Why Shop With Us */}
                <div className="space-y-4">
                  <h3 className="font-semibold text-center">কেন আমাদের থেকে কিনবেন?</h3>
                  <div className="grid gap-3">
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">প্রিমিয়াম মানের পণ্য</p>
                        <p className="text-xs text-muted-foreground">১০০% অথেন্টিক ও মান নিশ্চিত</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">দ্রুত ডেলিভারি</p>
                        <p className="text-xs text-muted-foreground">ঢাকায় ১-২ দিন, ঢাকার বাইরে ২-৩ দিন</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">ক্যাশ অন ডেলিভারি</p>
                        <p className="text-xs text-muted-foreground">পণ্য হাতে পেয়ে টাকা দিন</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-3 pt-2">
                  <Button 
                    onClick={() => navigate('/shop')} 
                    className="w-full h-12 text-base font-semibold"
                    size="lg"
                  >
                    <Package className="h-5 w-5 mr-2" />
                    শপিং শুরু করুন
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={() => navigate('/')} 
                    className="w-full"
                  >
                    হোমপেজে যান
                  </Button>
                </div>
              </div>
            </div>

            {/* Help Text */}
            <p className="text-center text-sm text-muted-foreground mt-6">
              সাহায্য দরকার? WhatsApp-এ যোগাযোগ করুন
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  const createOrder = async (data: CheckoutFormData) => {
    return submitStorefrontOrder({
      name: data.name,
      phone: normalizeCheckoutPhone(data.phone),
      address: withDistrict(data.address, district),
      notes: data.notes,
      shippingZone: resolveShippingZone(shippingZone),
      items,
      deviceId: getDeviceId(),
      requiresAdvancePayment: false,
      advancePaymentAmount: 0,
      riskScore: 0,
      isFlagged: false,
    });
  };

  const handleSuccessfulOrder = (saved: OrderSubmissionResult, data: CheckoutFormData) => {
    const {orderNumber,customerId}=saved;
    clearOrderRequestId();
    // Clear checkout draft on successful order
    clearCheckoutDraft();
    draftCapture.converted(saved.orderId);

    // Cleanup abandoned checkout entry (immediate + delayed retry for race condition)
    const cleanupBody = { action: 'cleanup', phone: normalizeCheckoutPhone(data.phone), device_id: getDeviceId() };
    supabase.functions.invoke('abandoned-checkout', { body: cleanupBody })
      .catch((err) => console.log('Abandoned cleanup (non-blocking):', err));
    // Delayed retry: catches abandoned orders created by concurrent save requests
    setTimeout(() => {
      supabase.functions.invoke('abandoned-checkout', { body: cleanupBody }).catch(() => {});
    }, 5000);

    // Browser OrderPlaced is emitted by the shared submission service using the saved result.

    
    const showSuccess = () => setOrderSuccess({
      orderNumber,
      orderId: saved.orderId,
      customerName: data.name,
      customerPhone: data.phone,
      customerAddress: data.address,
      items: items.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        size: item.size,
        quantity: item.quantity,
        price: unitPrice(item.price, item.tiers, item.quantity),
      })),
      subtotal:saved.subtotal,
      shippingCost:saved.shippingCost,
      total:saved.total,
      shippingZone: resolveShippingZone(shippingZone),
    });
    if (payMethod === 'cod') showSuccess();
    else void startOnlinePayment(saved.orderId, payMethod).then((url) => { if (url) window.location.assign(url); else showSuccess(); });
    clearCart();

    // Auto-register customer account silently (don't block checkout)
    const phoneFormatted = data.phone.replace(/\D/g, '');
    supabase.functions.invoke('customer-auth', {
      body: { action: 'auto-register', phone: data.phone, customer_id: customerId },
    }).catch((err) => console.log('Auto-register (non-blocking):', err));
  };

  const proceedWithOrder = async (data: CheckoutFormData) => {
    setIsSubmitting(true);
    setSubmitError(null);
    setDebugError(null);
    setDebugResponse(null);

    const t0 = performance.now();
    try {
      const saved = await createOrder(data);
      console.log(`[checkout] createOrder (cod) took ${Math.round(performance.now() - t0)}ms`);
      trackCheckoutSubmit({ outcome: 'success' });

      handleSuccessfulOrder(saved, data);
    } catch (error: any) {
      console.error('Checkout error:', error);
      trackCheckoutSubmit({
        outcome: error?.errorCode === 'ORDER_COOLDOWN' || error?.errorCode === 'CUSTOMER_BLOCKED' ? 'blocked' : 'server_error',
        failure: error?.errorCode || classifyCheckoutError(error),
      });
      if (error?.errorCode === 'ORDER_COOLDOWN') {
        const hours = error?.time_window_hours || 24;
        const maxOrders = error?.max_orders || 1;
        setOrderBlockError({
          code: 'ORDER_COOLDOWN',
          message: `আপনি গত ${hours} ঘণ্টায় ${maxOrders} টি অর্ডার করেছেন। অনুগ্রহ করে ${hours} ঘণ্টা পর আবার চেষ্টা করুন।`,
          earliest_retry_at: error?.earliest_retry_at,
          time_window_hours: hours,
          max_orders: maxOrders,
        });
        setShowOrderLimitModal(true);
      } else if (error?.errorCode === 'CUSTOMER_BLOCKED') {
        setOrderBlockError({
          code: 'CUSTOMER_BLOCKED',
          message: 'আপনার অ্যাকাউন্ট ব্লক করা হয়েছে।',
        });
      } else {
        if (isAdmin) {
          setDebugError(error);
        }
        const message = checkoutErrorMessage(error);
        setSubmitError(message);
        toast.error(message);
      }
    } finally {
      setIsSubmitting(false);
      releaseSubmitLock();
    }
  };

  const reportInvalid = (fields: ReturnType<typeof orderedInvalidFields>) => {
    releaseSubmitLock();
    if (fields.length === 0) return;
    setShippingZoneError(fields.includes('shipping_zone'));
    toast.error(describeInvalidFields(fields));
    trackCheckoutSubmit({ outcome: 'invalid_form', fields });
    if (fields[0] !== 'shipping_zone') form.setFocus(fields[0]);
  };

  const onInvalid = (errors: FieldErrors<CheckoutFormData>) => {
    reportInvalid(orderedInvalidFields(Object.keys(errors), !shippingZone));
  };

  const onSubmit = async (data: CheckoutFormData) => {
    if (!shippingZone) {
      reportInvalid(['shipping_zone']);
      return;
    }
    setShippingZoneError(false);
    {const cfc=claimCheckoutEvent(checkoutSignature(items),'cfc');if(cfc)void trackMetaEvent('CheckoutFormComplete',{content_ids:items.map(i=>i.productId),value:getCartTotal(),currency:'BDT',num_items:items.reduce((n,i)=>n+i.quantity,0)},{eventId:cfc,customer:{...data,shippingZone},eventSourceUrl:window.location.href}).catch(()=>{});}

    await proceedWithOrder(data);
  };


  return (
    <Layout>
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
        {/* Stepper */}
        <CheckoutStepper 
          currentStep={currentStep}
          completedSteps={completedSteps}
          isLoading={stepLoading}
        />

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Form Section */}
          <div className="lg:col-span-3 space-y-6">
            {/* Order Block Error */}
            {orderBlockError && (
              <div className="rounded-xl border-2 border-destructive bg-destructive/5 p-4 md:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0 mt-0.5">
                    {orderBlockError.code === 'CUSTOMER_BLOCKED' ? (
                      <ShieldAlert className="h-5 w-5 text-destructive" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-destructive text-base">
                      {orderBlockError.code === 'CUSTOMER_BLOCKED' ? 'অ্যাকাউন্ট ব্লক করা হয়েছে' : 'অর্ডার সীমা অতিক্রম'}
                    </p>
                    <p className="text-sm text-foreground/80">
                      {orderBlockError.message}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-background rounded-lg p-3 border border-border">
                  <Phone className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm text-muted-foreground">জরুরি প্রয়োজনে কল করুন:</span>
                  <a href="tel:01344519200" className="text-sm font-semibold text-primary hover:underline">
                    ০১৩৪৪৫১৯২০০
                  </a>
                </div>
              </div>
            )}

            {/* Draft Restored Notice */}
            {draftRestored && !orderBlockError && (
              <Alert className="bg-accent/10 border-accent/30">
                <Info className="h-4 w-4" />
                <AlertDescription>
                  আপনার আগের তথ্য পুনরুদ্ধার করা হয়েছে।
                </AlertDescription>
              </Alert>
            )}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-6">
                {/* Personal Info */}
                <div className="bg-card rounded-xl border p-4 md:p-6 space-y-4">
                  <h2 className="font-semibold flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center">1</span>
                    ব্যক্তিগত তথ্য
                  </h2>

                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>পুরো নাম *</FormLabel>
                        <FormControl>
                          <Input autoComplete="name" className="min-h-12 text-base" placeholder="Your name" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>মোবাইল নম্বর *</FormLabel>
                        <FormControl>
                          <Input type="tel" inputMode="tel" autoComplete="tel" className="min-h-12 text-base" placeholder="01XXXXXXXXX" {...field} />
                        </FormControl>
                        <FormMessage />
                        <DuplicateOrderWarning duplicateProducts={duplicateProducts} />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>সম্পূর্ণ ঠিকানা *</FormLabel>
                        <FormControl>
                          <Textarea 
                            placeholder="বাসা, রোড, এলাকা, শহর"
                            className="min-h-[80px]"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                        {prefilled && <p className="text-xs text-emerald-700 font-bangla" data-testid="returning-prefill-note">আপনার আগের ঠিকানা বসানো হয়েছে। ভুল হলে বদলে নিন।</p>}
                      </FormItem>
                    )}
                  />

                </div>

                {/* Shipping Zone */}
                <div className="bg-card rounded-xl border p-4 md:p-6 space-y-4">
                  <h2 className="font-semibold flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center">2</span>
                    ডেলিভারি এলাকা
                  </h2>

                  {shippingZoneError && (
                    <p className="text-sm text-destructive font-medium">⚠️ অনুগ্রহ করে ডেলিভারি এলাকা সিলেক্ট করুন</p>
                  )}

                  <DistrictPicker value={district} onChange={(d) => { setDistrict(d); setShippingZone(zoneForDistrict(d)); setShippingZoneError(false); }} />

                  <RadioGroup
                    value={shippingZone || ''}
                    onValueChange={(value) => {
                      setShippingZone(value as ShippingZone);
                      setShippingZoneError(false);

                    }}
                    className="space-y-3"
                  >
                    <div className={`flex items-center justify-between p-4 rounded-lg border-2 cursor-pointer transition-colors ${shippingZone === 'inside_dhaka' ? 'border-primary bg-primary/5' : shippingZoneError ? 'border-destructive' : 'border-muted'}`}>
                      <div className="flex items-center gap-3">
                        <RadioGroupItem value="inside_dhaka" id="inside_dhaka" />
                        <Label htmlFor="inside_dhaka" className="cursor-pointer">
                          <div className="font-medium">ঢাকার ভিতরে</div>
                          <div className="text-sm text-muted-foreground">১-২ দিনে ডেলিভারি</div>
                        </Label>
                      </div>
                      <div className="font-semibold">{freeShipping ? 'ফ্রি' : `${t('common.taka')}${shippingRates?.inside_dhaka ?? 80}`}</div>
                    </div>

                    <div className={`flex items-center justify-between p-4 rounded-lg border-2 cursor-pointer transition-colors ${shippingZone === 'outside_dhaka' ? 'border-primary bg-primary/5' : shippingZoneError ? 'border-destructive' : 'border-muted'}`}>
                      <div className="flex items-center gap-3">
                        <RadioGroupItem value="outside_dhaka" id="outside_dhaka" />
                        <Label htmlFor="outside_dhaka" className="cursor-pointer">
                          <div className="font-medium">ঢাকার বাইরে</div>
                          <div className="text-sm text-muted-foreground">২-৩ দিনে ডেলিভারি</div>
                        </Label>
                      </div>
                      <div className="font-semibold">{freeShipping ? 'ফ্রি' : `${t('common.taka')}${shippingRates?.outside_dhaka ?? 130}`}</div>
                    </div>
                  </RadioGroup>
                  {freeShipping && (
                    <p className="mt-3 rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
                      🚚 ফ্রি ডেলিভারি — ঢাকার ভিতরে ও বাহিরে সম্পূর্ণ ফ্রি
                    </p>
                  )}
                </div>

                {/* Payment Method */}
                <div className="bg-card rounded-xl border p-4 md:p-6 space-y-4">
                  <h2 className="font-semibold flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm flex items-center justify-center">3</span>
                    পেমেন্ট পদ্ধতি
                  </h2>

                  <div className="p-4 rounded-lg bg-muted/50 border">
                    <div className="flex items-center gap-3">
                      <Package className="h-5 w-5" />
                      <div>
                        <div className="font-medium">ক্যাশ অন ডেলিভারি</div>
                        <div className="text-sm text-muted-foreground">পণ্য হাতে পেয়ে টাকা দিন</div>
                      </div>
                    </div>
                  </div>
                </div>

                <PaymentMethodPicker value={payMethod} onChange={setPayMethod} disabled={isSubmitting} />

                <CheckoutSubmitProgress active={isSubmitting} />
                {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}

                <Button 
                  type="submit" 
                  size="lg" 
                  className="w-full"
                  disabled={uiLocked || isSubmitting || form.formState.isSubmitting}
                  onClick={(e) => {
                    // Instant lock BEFORE RHF validation runs, to give immediate
                    // visual feedback and prevent double-submits from fast taps.
                    // We do NOT show a success state here — only disable the button.
                    if (submitLockRef.current) {
                      e.preventDefault();
                      return;
                    }
                    submitLockRef.current = true;
                    setUiLocked(true);
                  }}
                >
                  {(uiLocked || isSubmitting) ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Processing your order...
                    </>
                  ) : (
                    <>{payMethod === 'cod' ? 'Confirm Order (Cash on Delivery)' : 'Confirm Order & Pay Online'}</>
                  )}
                </Button>
              </form>
            </Form>

            {/* Admin Debug Panel */}
            {isAdmin && (debugResponse || debugError) && (
              <Collapsible open={isDebugOpen} onOpenChange={setIsDebugOpen}>
                <div className="bg-muted/30 rounded-lg border p-4">
                  <CollapsibleTrigger className="flex items-center gap-2 w-full">
                    <Bug className="h-4 w-4" />
                    <span className="font-medium text-sm">Debug Info</span>
                    <span className="text-xs text-muted-foreground ml-auto">
                      {isDebugOpen ? 'Click to collapse' : 'Click to expand'}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-4 space-y-4">
                    {debugResponse && (
                      <div>
                        <p className="text-xs font-medium mb-1 text-primary">Response:</p>
                        <pre className="text-xs bg-background p-2 rounded overflow-auto max-h-48">
                          {JSON.stringify(debugResponse, null, 2)}
                        </pre>
                      </div>
                    )}
                    {debugError && (
                      <div>
                        <p className="text-xs font-medium mb-1 text-destructive">Error:</p>
                        <pre className="text-xs bg-background p-2 rounded overflow-auto max-h-48 text-destructive">
                          {JSON.stringify(debugError, null, 2)}
                        </pre>
                      </div>
                    )}
                  </CollapsibleContent>
                </div>
              </Collapsible>
            )}
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-2">
            <div className="bg-card rounded-xl border p-4 md:p-6 sticky top-24">
              <h2 className="font-semibold mb-4">অর্ডার সারাংশ</h2>

              <CheckoutLineItems />


              <div className="space-y-3 py-4">
                <div className="flex justify-between text-sm">
                  <span>{t('checkout.subtotal')}</span>
                  <span>{t('common.taka')}{subtotal}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>{t('checkout.shippingCost')}</span>
                  <span>{shippingZone ? `${t('common.taka')}${shippingCost}` : 'Select delivery area'}</span>
                </div>
              </div>

              <div className="flex justify-between font-semibold text-lg pt-4 border-t">
                <span>{t('checkout.total')}</span>
                <span className="text-primary">{t('common.taka')}{total}</span>
              </div>

            </div>
          </div>
        </div>
      </div>





      {/* Order Limit Modal */}
      <OrderLimitModal
        open={showOrderLimitModal}
        onClose={() => setShowOrderLimitModal(false)}
        earliestRetryAt={orderBlockError?.earliest_retry_at}
        timeWindowHours={orderBlockError?.time_window_hours}
        maxOrders={orderBlockError?.max_orders}
      />
    </Layout>
  );
};

export default Checkout;
