import { bnTaka } from '@/lib/bnNumber';
import { useReturningPrefill } from '@/hooks/useReturningPrefill';
import { zoneForDistrict } from '@/lib/bdDistricts';
import { useCheckoutDraftCapture } from '@/hooks/useCheckoutDraftCapture';
import { useQuery } from '@tanstack/react-query';
import { clearCoupon, getCoupon } from '@/lib/coupon';
import { NO_OFFER, bumpText, nextStepText, progressPercent, type OfferQuote, type OrderBump } from '@/lib/offers';
import { unitPrice } from '@/lib/quantityTiers';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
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
import { AlertTriangle, Check, Loader2, X, Info, ShieldAlert, Phone } from 'lucide-react';
import CheckoutSubmitProgress from './CheckoutSubmitProgress';
import { warmCheckout } from '@/lib/checkoutWarmup';
import { Alert, AlertDescription } from '@/components/ui/alert';

import { useDuplicateOrderCheck } from '@/hooks/useDuplicateOrderCheck';
import DuplicateOrderWarning from '@/components/checkout/DuplicateOrderWarning';
import OrderLimitModal from '@/components/checkout/OrderLimitModal';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { ScrollArea } from '@/components/ui/scroll-area';
import CheckoutLineItems from '@/components/checkout/CheckoutLineItems';
import { clearOrderRequestId, submitStorefrontOrder, type OrderSubmissionResult } from '@/services/orderSubmission';
import { useCartFreeShipping } from '@/hooks/useCartFreeShipping';
import { cacheCheckoutSuccess, successSummary } from '@/lib/checkoutSuccessCache';
import { clarityEvent, claritySet, clarityUpgrade, trackOrderFormError } from '@/lib/clarityEvents';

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
  type CheckoutField,
  type CheckoutFormData,
} from '@/lib/checkoutValidation';
import type { FieldErrors } from 'react-hook-form';

/** Submit outcome, so "customer left" vs "order failed" is answerable from data. */
const trackCheckoutSubmit = (properties: Record<string, unknown>) => {
  window.__lovableEvents?.track?.('project.checkout_submit', { surface: 'popup', ...properties });
};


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
    if (parsed.v !== 1 || typeof parsed.updatedAt !== 'number' || !parsed.data) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    if (Date.now() - parsed.updatedAt > CHECKOUT_DRAFT_TTL_MS) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    return parsed.data;
  } catch {
    try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
    return null;
  }
};

const saveCheckoutDraft = (data: CheckoutDraft['data']): void => {
  try {
    const hasContent = data.name || data.phone || data.address || data.notes;
    if (!hasContent) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return;
    }
    const draft: CheckoutDraft = { v: 1, updatedAt: Date.now(), data };
    localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {}
};

const clearCheckoutDraft = (): void => {
  try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
};

/**
 * The order form. By default it is the pop-up opened by the cart. With `inline` it is drawn in place (landing pages);
 * `inlineActive` then plays the role of "the form is open": it turns on once the visitor starts using the form, so the
 * InitiateCheckout event, draft saving and the coupon check start at that moment and not when the page loads.
 */
import PaymentMethodPicker from '@/components/checkout/PaymentMethodPicker';
import { startOnlinePayment } from '@/lib/onlinePayment';

const CheckoutModal = ({ inline = false, inlineActive = false, submitLabel }: { inline?: boolean; inlineActive?: boolean; submitLabel?: string } = {}) => {
  const { isCheckoutOpen: modalOpen, setCheckoutOpen, items, clearCart, getCartTotal } = useCart();
  const isCheckoutOpen = inline ? inlineActive : modalOpen;
  const { isAdmin, user, isCustomer } = useAuth();
  const { data: shippingRates } = useShippingRates();
  const navigate = useNavigate();

  const [shippingZone, setShippingZone] = useState<ShippingZone | null>(DEFAULT_SHIPPING_ZONE);
  const [shippingZoneError, setShippingZoneError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [payMethod, setPayMethod] = useState('cod');
  const [orderBlockError, setOrderBlockError] = useState<{ code: string; message: string; earliest_retry_at?: string; time_window_hours?: number; max_orders?: number } | null>(null);
  const [showOrderLimitModal, setShowOrderLimitModal] = useState(false);
  const [initiateCheckoutFired, setInitiateCheckoutFired] = useState(false);

  const hasRestoredRef = useRef(false);
  const submitLockRef = useRef(false);

  // Get the order path ready while the customer fills the form, so the
  // Confirm tap only waits for the order itself.
  useEffect(() => {
    if (isCheckoutOpen) warmCheckout();
  }, [isCheckoutOpen]);

  // Clarity funnel: form opened, then the first time anything is typed.
  const formStartedRef = useRef(false);
  useEffect(() => {
    if (!isCheckoutOpen) { formStartedRef.current = false; return; }
    clarityEvent('order_form_open');
  }, [isCheckoutOpen]);

  const form = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchema),
    mode: 'onChange',
    defaultValues: { name: '', phone: '', address: '', notes: '' },
  });
  const watchPhone = form.watch('phone');
  const { duplicateProducts } = useDuplicateOrderCheck(watchPhone, items);

  // The visitor IP is resolved server-side by the place-order function from the
  // real request headers. The old third-party api.ipify.org lookup ran on every
  // checkout open, was never read anywhere, and added an external round trip to
  // the checkout path — removed.

  // Restore draft on mount
  useEffect(() => {
    if (hasRestoredRef.current || !isCheckoutOpen) return;
    hasRestoredRef.current = true;
    
    const draft = loadCheckoutDraft();
    if (draft) {
      form.reset({ name: draft.name || '', phone: draft.phone || '', address: draft.address || '', notes: draft.notes || '' });
      if (draft.shippingZone) setShippingZone(draft.shippingZone);
      setDraftRestored(true);
    } else if (user && isCustomer) {
      supabase.functions.invoke('customer-auth', {
        body: { action: 'get-profile' },
      }).then(({ data }) => {
        if (data?.profile) {
          const p = data.profile;
          form.reset({
            name: p.name || '', phone: p.phone || '',
            address: [p.address, p.area, p.city].filter(Boolean).join(', ') || '', notes: '',
          });
          setDraftRestored(true);
        }
      }).catch(() => {});
    }
  }, [isCheckoutOpen, form, user, isCustomer]);

  const phoneValue = form.watch('phone');
  // A returning customer's last delivery details, filled in when they type their number (same browser only).
  const prefilled = useReturningPrefill(form, phoneValue, isCheckoutOpen, (d) => { setShippingZone(zoneForDistrict(d)); setShippingZoneError(false); });
  const watchedName = form.watch('name');
  const watchedAddress = form.watch('address');
  const watchedNotes = form.watch('notes');

  useEffect(() => {
    if (!isCheckoutOpen || formStartedRef.current || !form.formState.isDirty) return;
    formStartedRef.current = true;
    clarityEvent('order_form_start');
  }, [isCheckoutOpen, watchedName, phoneValue, watchedAddress, form.formState.isDirty]);
  useEffect(() => { if (isCheckoutOpen && shippingZone) claritySet('delivery_zone', shippingZone === 'inside_dhaka' ? 'dhaka' : 'outside'); }, [isCheckoutOpen, shippingZone]);

  // A stale "order not placed" notice must not linger once the customer edits.
  useEffect(() => { setSubmitError(null); }, [watchedName, phoneValue, watchedAddress, shippingZone]);

  const freeShipping = useCartFreeShipping(items.map((i) => i.productId));
  const cartSubtotal = getCartTotal();
  // Order bump (Marketing → Offers): one add-on the customer can tick. The server prices it again from the offer.
  const [bumpOn, setBumpOn] = useState(false);
  const bumpProductIds = items.map((i) => i.productId);
  const { data: bump } = useQuery({
    queryKey: ['order-bump', bumpProductIds.join(','), cartSubtotal],
    enabled: isCheckoutOpen && cartSubtotal > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.rpc('public_order_bump' as never, { _product_ids: bumpProductIds, _subtotal: cartSubtotal } as never);
      return (data as OrderBump | null) ?? null;
    },
  });
  const bumpApplied = bumpOn && bump ? bump : null;
  const subtotal = cartSubtotal + (bumpApplied ? bumpApplied.price : 0);
  // Coupon from the ad link: shown here, checked again by the server when the order is placed.
  const couponCode = getCoupon();
  // Some coupons depend on the customer (first order, per customer, personal): they are checked once a full phone number is typed.
  const couponPhone = /^(?:\+?88)?01[3-9]\d{8}$/.test((phoneValue || '').replace(/[\s-]/g, '')) ? phoneValue : '';
  const { data: couponQuote } = useQuery({
    queryKey: ['coupon-quote', couponCode, subtotal, couponPhone],
    enabled: isCheckoutOpen && !!couponCode && subtotal > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.rpc('public_coupon_quote' as never, { _code: couponCode, _subtotal: subtotal, _phone: couponPhone || null } as never);
      return data as { valid: boolean; code: string; discount: number; message: string | null; needs_phone?: boolean; customer_rule?: boolean } | null;
    },
  });
  const couponDiscount = couponQuote?.valid ? couponQuote.discount : 0;
  // Offer rules (Marketing → Offers): cart steps, buy-X-get-Y, bundles and free delivery. Display only; the server decides again.
  const offerLines = items.map((i) => ({ product_id: i.productId, unit_price: unitPrice(i.price, i.tiers, i.quantity), quantity: i.quantity }));
  const { data: offerQuoteData } = useQuery({
    queryKey: ['offer-quote', subtotal, shippingZone, couponDiscount > 0, offerLines.map((l) => `${l.product_id}:${l.unit_price}:${l.quantity}`).join(',')],
    enabled: isCheckoutOpen && subtotal > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.rpc('public_offer_quote' as never, { _subtotal: subtotal, _zone: shippingZone, _has_coupon: couponDiscount > 0, _lines: offerLines } as never);
      return (data as OfferQuote | null) ?? NO_OFFER;
    },
  });
  const offerQuote = offerQuoteData ?? NO_OFFER;
  const offerFreeShipping = offerQuote.free_shipping && !freeShipping;
  const shippingCost = freeShipping || offerFreeShipping ? 0 : shippingZone
    ? (shippingRates?.[shippingZone] ?? (shippingZone === 'inside_dhaka' ? 80 : 130))
    : 0;
  const offerDiscount = Math.min(offerQuote.discount, Math.max(0, subtotal - couponDiscount));
  const nudge = freeShipping && offerQuote.next?.kind === 'free_shipping' ? null : nextStepText(offerQuote.next, bnTaka);
  const total = subtotal + shippingCost - couponDiscount - offerDiscount;
  // Regular price of the cart (each item's struck-out price where it has one) and what the offer saves.
  const regularTotal = items.reduce((sum, i) => sum + (i.comparePrice && i.comparePrice > i.price ? i.comparePrice : i.price) * i.quantity, 0);
  const offerSaving = Math.max(0, Math.round(regularTotal - cartSubtotal));

  // Draft persistence is local-only and cheap, so it stays on a short debounce.
  useEffect(() => {
    if (!hasRestoredRef.current || !isCheckoutOpen) return;
    const debounce = setTimeout(() => {
      saveCheckoutDraft({
        name: watchedName || '', phone: phoneValue || '',
        address: watchedAddress || '', notes: watchedNotes || '',
        shippingZone,
      });
    }, 400);
    return () => clearTimeout(debounce);
  }, [watchedName, phoneValue, watchedAddress, watchedNotes, shippingZone, isCheckoutOpen]);

  const draftCapture = useCheckoutDraftCapture({ phone: phoneValue, name: watchedName,
    address: watchedAddress, shippingZone, items }, isCheckoutOpen, isSubmitting);

  useEffect(()=>{if(!isCheckoutOpen){setInitiateCheckoutFired(false);formCompleteFiredRef.current=false;checkoutEventId.current=crypto.randomUUID();}},[isCheckoutOpen]);
  // Fire InitiateCheckout event once
  useEffect(() => {
    if (items.length > 0 && isCheckoutOpen && !initiateCheckoutFired) {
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
  }, [items, isCheckoutOpen, initiateCheckoutFired, getCartTotal]);

  const formCompleteFiredRef = useRef(false);
  const checkoutEventId = useRef(crypto.randomUUID());

  const createOrder = async (data: CheckoutFormData) => {
    return submitStorefrontOrder({
      name: data.name,
      phone: normalizeCheckoutPhone(data.phone),
      address: data.address,
      // Notes are written by staff in the admin panel (they become the courier note).
      notes: undefined,
      shippingZone: resolveShippingZone(shippingZone),
      items,
      deviceId: getDeviceId(),
      requiresAdvancePayment: false,
      advancePaymentAmount: 0,
      riskScore: 0,
      isFlagged: false,
      couponCode: couponDiscount > 0 ? couponCode : null,
      bumpOfferId: bumpApplied ? bumpApplied.offer_id : null,
    });
  };

  const handleSuccessfulOrder = (saved: OrderSubmissionResult, data: CheckoutFormData) => {
    const {orderNumber,customerId}=saved;
    clearOrderRequestId();
    clearCheckoutDraft();
    clarityEvent('order_success');
    clearCoupon();
    clarityUpgrade('order_success');
    draftCapture.converted(saved.orderId);
    // Cleanup abandoned checkout (immediate + delayed retry for race condition)
    const cleanupBody = { action: 'cleanup', phone: normalizeCheckoutPhone(data.phone), device_id: getDeviceId() };
    supabase.functions.invoke('abandoned-checkout', { body: cleanupBody }).catch(() => {});
    setTimeout(() => {
      supabase.functions.invoke('abandoned-checkout', { body: cleanupBody }).catch(() => {});
    }, 5000);

    // Browser OrderPlaced is emitted by the shared submission service using the saved result.

    
    // The success page gets only the order number, total and products; it loads the rest from the server.
    const successData = successSummary({
      orderNumber, total: saved.total,
      items: items.map((item) => ({ productName: item.productName, quantity: item.quantity, price: unitPrice(item.price, item.tiers, item.quantity) })),
    });
    cacheCheckoutSuccess(orderNumber, successData);
    clearCart();
    setCheckoutOpen(false);
    const goSuccess = () => navigate(`/order-success?order=${encodeURIComponent(orderNumber)}&k=${encodeURIComponent(saved.orderId)}`, { state: { orderSuccess: successData } });
    if (payMethod === 'cod') goSuccess();
    else {
      // The order is already placed (as Cash on Delivery); if the provider cannot be reached it simply stays that way.
      void startOnlinePayment(saved.orderId, payMethod).then((url) => { if (url) window.location.assign(url); else goSuccess(); });
    }

    supabase.functions.invoke('customer-auth', {
      body: { action: 'auto-register', phone: data.phone, customer_id: customerId },
    }).catch(() => {});
  };

  const proceedWithOrder = async (data: CheckoutFormData) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const saved = await createOrder(data);
      trackCheckoutSubmit({ outcome: 'success' });
      handleSuccessfulOrder(saved, data);
    } catch (error: any) {
      clarityEvent('order_failed');
      trackCheckoutSubmit({
        outcome: error?.errorCode === 'ORDER_COOLDOWN' || error?.errorCode === 'CUSTOMER_BLOCKED' ? 'blocked' : 'server_error',
        failure: error?.errorCode || classifyCheckoutError(error),
      });
      if (error?.errorCode === 'ORDER_COOLDOWN') {
        setOrderBlockError({ code: 'ORDER_COOLDOWN', message: `You've reached the order limit. Please try again later.`, earliest_retry_at: error?.earliest_retry_at, time_window_hours: error?.time_window_hours, max_orders: error?.max_orders });
        setShowOrderLimitModal(true);
      } else if (error?.errorCode === 'CUSTOMER_BLOCKED') {
        setOrderBlockError({ code: 'CUSTOMER_BLOCKED', message: 'Your account has been blocked.' });
      } else {
        const message = checkoutErrorMessage(error);
        setSubmitError(message);
        toast.error(message);
      }
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Tell the customer exactly what is missing (all at once, in Bangla) and take
  // them to it. Previously a tap on "Confirm" with a short address or no delivery
  // area did nothing visible, so customers left believing they had ordered.
  const reportInvalid = (fields: CheckoutField[]) => {
    if (fields.length === 0) return;
    const message = describeInvalidFields(fields);
    setShippingZoneError(fields.includes('shipping_zone'));
    setSubmitError(message);
    toast.error(message);
    trackCheckoutSubmit({ outcome: 'invalid_form', fields });
    trackOrderFormError(fields.join(','));
    const first = fields[0];
    if (first === 'shipping_zone') {
      const trigger = document.getElementById('shipping-zone');
      trigger?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      trigger?.focus({ preventScroll: true });
    } else {
      form.setFocus(first);
    }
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


  if (items.length === 0) return null;

  const submitting = isSubmitting || form.formState.isSubmitting;

  const content = (
    <>
          <div className={inline ? "" : "min-h-0 flex-1 overflow-y-auto overscroll-contain"}>
            <div className={inline ? "space-y-3 py-1" : "space-y-3 p-4"}>
                  {/* Order Block Error */}
                  {orderBlockError && (
                    <div className="rounded-xl border-2 border-destructive bg-destructive/5 p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0">
                          {['CUSTOMER_BLOCKED', 'IP_BLOCKED', 'DEVICE_BLOCKED', 'PHONE_BLOCKED'].includes(orderBlockError.code) ? (
                            <ShieldAlert className="h-5 w-5 text-destructive" />
                          ) : (
                            <AlertTriangle className="h-5 w-5 text-destructive" />
                          )}
                        </div>
                        <div className="space-y-1">
                          <p className="font-bold text-destructive text-sm">
                            {orderBlockError.code === 'CUSTOMER_BLOCKED' ? 'Account Blocked' 
                              : orderBlockError.code === 'IP_BLOCKED' ? 'IP Blocked'
                              : orderBlockError.code === 'DEVICE_BLOCKED' ? 'Device Blocked'
                              : orderBlockError.code === 'PHONE_BLOCKED' ? 'Phone Blocked'
                              : 'Order Limit Reached'}
                          </p>
                          <p className="text-sm text-foreground/80">{orderBlockError.message}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Checkout Form */}
                  <Form {...form}>
                    <form id="product-checkout-form" onSubmit={(e) => { clarityEvent('order_form_submit'); return form.handleSubmit(onSubmit, onInvalid)(e); }} noValidate className="space-y-3">
                      {/* Personal Info */}
                      <fieldset disabled={submitting} className="m-0 min-w-0 space-y-2.5 border-0 p-0 font-bangla">

                        {inline && <h3 className="text-xl font-bold">বিলিং ডিটেলস</h3>}

                        <FormField control={form.control} name="name" render={({ field }) => (
                          <FormItem className="space-y-1.5">
                            <FormLabel className="text-[17px] font-bold text-foreground">আপনার নাম লিখুন *</FormLabel>
                            <FormControl><Input autoComplete="name" className="h-14 rounded-xl border-2 text-lg" placeholder="আপনার পুরো নাম" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="address" render={({ field }) => (
                          <FormItem className="space-y-1.5">
                            <FormLabel className="text-[17px] font-bold text-foreground">সম্পূর্ণ ঠিকানা *</FormLabel>
                            <FormControl><Textarea rows={2} autoComplete="street-address" className="min-h-[88px] rounded-xl border-2 text-lg" placeholder="বাসা, রোড, এলাকা, থানা, জেলা" {...field} /></FormControl>
                            <FormMessage />
                            {prefilled && <p className="text-sm text-emerald-700 font-bangla" data-testid="returning-prefill-note">আপনার আগের ঠিকানা বসানো হয়েছে। ভুল হলে বদলে নিন।</p>}
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="phone" render={({ field }) => (
                          <FormItem className="space-y-1.5">
                            <FormLabel className="text-[17px] font-bold text-foreground">আপনার মোবাইল নাম্বার লিখুন *</FormLabel>
                            <FormControl><Input type="tel" inputMode="numeric" autoComplete="tel" className="h-14 rounded-xl border-2 text-lg" placeholder="01XXXXXXXXX" {...field} /></FormControl>
                            <FormMessage />
                            <DuplicateOrderWarning duplicateProducts={duplicateProducts} />
                          </FormItem>
                        )} />

                        {/* Shipping Zone — always pre-selected so it can never block an order */}
                          {!freeShipping && <div className="space-y-1">
                            <Label id="shipping-zone-label" className="text-sm font-medium">ডেলিভারি এলাকা *</Label>
                            <div id="shipping-zone" role="radiogroup" aria-labelledby="shipping-zone-label" tabIndex={-1} className="grid grid-cols-2 gap-2">
                              {(['inside_dhaka', 'outside_dhaka'] as const).map((zone) => {
                                const selected = shippingZone === zone;
                                return (
                                  <Button
                                    key={zone}
                                    type="button"
                                    variant="outline"
                                    role="radio"
                                    aria-checked={selected}
                                    disabled={submitting}
                                    onClick={() => { setShippingZone(zone); setShippingZoneError(false); }}
                                    className={`relative min-h-12 rounded-lg border-2 px-2 py-2 text-center text-sm font-semibold transition-colors touch-manipulation ${selected ? 'border-primary bg-primary/10 text-primary' : shippingZoneError ? 'border-destructive' : 'border-muted'}`}
                                  >
                                    <span className="inline-flex items-center justify-center gap-1.5">
                                      {selected && <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" />}
                                      <span>{zone === 'inside_dhaka' ? 'ঢাকার ভিতরে' : 'ঢাকার বাইরে'}</span>
                                    </span>
                                  </Button>
                                );
                              })}
                            </div>
                            {shippingZoneError && (
                              <p className="text-destructive text-sm font-medium" role="alert">⚠️ ঢাকার ভিতরে না বাহিরে — একটি সিলেক্ট করুন</p>
                            )}
                          </div>}
                      </fieldset>
                    </form>
                  </Form>
            </div>
          </div>

          <div className={inline ? "space-y-2 pt-3" : "shrink-0 border-t border-border bg-background p-3 space-y-2"}>
                        {/* No price table (owner): the total is on the button; only say what is inside it. */}
                        {(!(freeShipping || offerFreeShipping) && shippingCost > 0 || couponDiscount > 0 || offerDiscount > 0 || bumpApplied) && (
                          <p className="text-center text-sm text-muted-foreground" data-order-summary>
                            {[bumpApplied ? `${bumpApplied.name} ${bnTaka(bumpApplied.price)} সহ` : '', !(freeShipping || offerFreeShipping) && shippingCost > 0 ? `ডেলিভারি চার্জ ${bnTaka(shippingCost)} সহ` : '', couponDiscount > 0 ? `কুপন ছাড় ${bnTaka(couponDiscount)}` : '', offerDiscount > 0 ? `${offerQuote.discount_name || 'অফার'} ছাড় ${bnTaka(offerDiscount)}` : ''].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {couponDiscount === 0 && couponQuote?.customer_rule && couponQuote.message && (
                          <p className="text-center text-xs text-muted-foreground" data-coupon-hint>কুপন {couponQuote.code}: {couponQuote.message}</p>
                        )}
                        {nudge && (
                          <div data-offer-nudge>
                            <p className="text-center text-xs font-semibold text-primary">{nudge}</p>
                            <div className="mx-auto mt-1 h-1.5 max-w-xs overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progressPercent(subtotal, offerQuote.next)} aria-valuemin={0} aria-valuemax={100}>
                              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progressPercent(subtotal, offerQuote.next)}%` }} />
                            </div>
                          </div>
                        )}

                      {bump && (
                        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 border-dashed p-3 text-sm touch-manipulation ${bumpOn ? 'border-primary bg-primary/5' : 'border-primary/40 bg-background'}`} data-order-bump>
                          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={bumpOn} disabled={submitting} onChange={(e) => setBumpOn(e.target.checked)} aria-label={bumpText(bump, bnTaka)} />
                          {bump.image_url && <img src={bump.image_url} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />}
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold leading-snug">{bumpText(bump, bnTaka)}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">{bump.name}{bump.regular_price > bump.price && <> · <span className="line-through">{bnTaka(bump.regular_price)}</span></>}</span>
                          </span>
                        </label>
                      )}

                      <PaymentMethodPicker value={payMethod} onChange={setPayMethod} disabled={submitting} />

                      {submitError && (
                        <Alert variant="destructive" role="alert" className="font-bangla">
                          <AlertTriangle className="h-4 w-4" />
                          <AlertDescription>{submitError}</AlertDescription>
                        </Alert>
                      )}

                      <Button
                        type="submit"
                        form="product-checkout-form"
                        className="w-full min-h-[62px] whitespace-normal rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 font-bangla font-extrabold text-xl touch-manipulation"
                        aria-busy={submitting}
                        disabled={submitting || !!orderBlockError}
                      >
                        {submitting ? (
                          <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> অর্ডার জমা হচ্ছে...</>
                        ) : (
                          `${inline && submitLabel ? submitLabel : 'অর্ডার কনফার্ম করুন'} — ${bnTaka(total)}`
                        )}
                      </Button>
          </div>
    </>
  );

  return (
    <>
      {inline ? <div data-inline-checkout className="font-bangla">{content}</div> : (
      <Dialog
        open={isCheckoutOpen}
        onOpenChange={(open) => {
          // Closing mid-submit made customers think the order was lost.
          if (!open && submitting) return;
          if (!open) draftCapture.flush();
          setCheckoutOpen(open);
        }}
      >
        <DialogContent aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()} className="w-[calc(100%-24px)] max-w-2xl max-h-[calc(100dvh-24px)] gap-0 p-0 flex flex-col overflow-hidden">
          <DialogTitle className="sr-only">Checkout</DialogTitle>

          {content}
        </DialogContent>
      </Dialog>
      )}

      <OrderLimitModal
        open={showOrderLimitModal}
        onClose={() => setShowOrderLimitModal(false)}
        earliestRetryAt={orderBlockError?.earliest_retry_at}
        timeWindowHours={orderBlockError?.time_window_hours}
        maxOrders={orderBlockError?.max_orders}
      />
    </>
  );
};

export default CheckoutModal;
