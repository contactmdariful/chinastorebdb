import { bnTaka } from '@/lib/bnNumber';
import DistrictPicker from '@/components/checkout/DistrictPicker';
import { withDistrict, zoneForDistrict } from '@/lib/bdDistricts';
import { useCheckoutDraftCapture } from '@/hooks/useCheckoutDraftCapture';
import { useQuery } from '@tanstack/react-query';
import { clearCoupon, getCoupon } from '@/lib/coupon';
import { unitPrice } from '@/lib/quantityTiers';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { useShippingRates } from '@/hooks/useSettings';
import { supabase } from '@/integrations/supabase/client';
import { ShippingZone } from '@/types/database';
import { toast } from 'sonner';
import { trackMetaEvent } from '@/lib/metaPixel';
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
  const [district, setDistrict] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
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
  const shippingCost = freeShipping ? 0 : shippingZone
    ? (shippingRates?.[shippingZone] ?? (shippingZone === 'inside_dhaka' ? 80 : 130))
    : 0;
  const subtotal = getCartTotal();
  // Coupon from the ad link: shown here, checked again by the server when the order is placed.
  const couponCode = getCoupon();
  const { data: couponQuote } = useQuery({
    queryKey: ['coupon-quote', couponCode, subtotal],
    enabled: isCheckoutOpen && !!couponCode && subtotal > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.rpc('public_coupon_quote' as never, { _code: couponCode, _subtotal: subtotal } as never);
      return data as { valid: boolean; code: string; discount: number; message: string | null } | null;
    },
  });
  const couponDiscount = couponQuote?.valid ? couponQuote.discount : 0;
  const total = subtotal + shippingCost - couponDiscount;
  // Regular price of the cart (each item's struck-out price where it has one) and what the offer saves.
  const regularTotal = items.reduce((sum, i) => sum + (i.comparePrice && i.comparePrice > i.price ? i.comparePrice : i.price) * i.quantity, 0);
  const offerSaving = Math.max(0, Math.round(regularTotal - subtotal));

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

    }
  }, [items, isCheckoutOpen, initiateCheckoutFired, getCartTotal]);

  const formCompleteFiredRef = useRef(false);
  const checkoutEventId = useRef(crypto.randomUUID());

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
      couponCode: couponDiscount > 0 ? couponCode : null,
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
            <div className="p-4 space-y-3">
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

                        <FormField control={form.control} name="name" render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel>আপনার নাম *</FormLabel>
                            <FormControl><Input autoComplete="name" className="h-11 text-base" placeholder="আপনার নাম লিখুন" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="phone" render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel>মোবাইল নম্বর *</FormLabel>
                            <FormControl><Input type="tel" inputMode="numeric" autoComplete="tel" className="h-11 text-base" placeholder="01XXXXXXXXX" {...field} /></FormControl>
                            <FormMessage />
                            <DuplicateOrderWarning duplicateProducts={duplicateProducts} />
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="address" render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel>সম্পূর্ণ ঠিকানা *</FormLabel>
                            <FormControl><Input autoComplete="street-address" className="h-11 text-base" placeholder="বাসা, রোড, এলাকা, জেলা" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                        {/* Optional note: closed until the customer switches it on; switching off clears it. */}
                        <FormField control={form.control} name="notes" render={({ field }) => {
                          const open = noteOpen || !!field.value;
                          return (
                            <FormItem className="space-y-2">
                              <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 text-sm text-muted-foreground">
                                <span>নোট দিতে চান? (ঐচ্ছিক)</span>
                                <Switch checked={open} onCheckedChange={(v) => { setNoteOpen(v); if (!v) field.onChange(''); }} aria-label="নোট দিতে চান" />
                              </label>
                              {open && <FormControl><Textarea rows={2} maxLength={250} className="min-h-[64px] text-base" placeholder="যেমন: অমুক তারিখের মধ্যে ডেলিভারি দিলে ভালো হয়" {...field} /></FormControl>}
                              <FormMessage />
                            </FormItem>
                          );
                        }} />

                        <DistrictPicker value={district} disabled={submitting} onChange={(d) => { setDistrict(d); setShippingZone(zoneForDistrict(d)); setShippingZoneError(false); }} />

                        {/* Shipping Zone — always pre-selected so it can never block an order */}
                          <div className="space-y-1">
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
                          </div>
                      </fieldset>
                    </form>
                  </Form>
            </div>
          </div>

          <div className="shrink-0 border-t border-border bg-background p-3 space-y-2">
                        {/* Compact summary (owner, Dec 2026): small rows, only the total stands out. */}
                        <div className="space-y-0.5 rounded-lg bg-muted/30 px-3 py-2 text-[13px] leading-snug" data-order-summary>
                          {offerSaving > 0 && (
                            <>
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">রেগুলার মূল্য</span>
                                <span className="text-muted-foreground line-through">{bnTaka(regularTotal)}</span>
                              </div>
                              <div className="flex justify-between" data-offer-discount>
                                <span className="text-muted-foreground">অফার ডিসকাউন্ট</span>
                                <span className="font-semibold text-emerald-700">−{bnTaka(offerSaving)}</span>
                              </div>
                            </>
                          )}
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">{offerSaving > 0 ? 'অফার মূল্য' : 'সাবটোটাল'}</span>
                            <span className="font-semibold">{bnTaka(subtotal)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">ডেলিভারি চার্জ</span>
                            <span className={freeShipping ? 'font-semibold text-primary' : ''}>{freeShipping ? 'ফ্রি' : shippingZone ? bnTaka(shippingCost) : 'এলাকা বেছে নিন'}</span>
                          </div>
                          {couponDiscount > 0 && (
                            <div className="flex justify-between" data-coupon-line>
                              <span className="text-muted-foreground">কুপন {couponQuote?.code}</span>
                              <span className="font-semibold text-emerald-700">−{bnTaka(couponDiscount)}</span>
                            </div>
                          )}
                          <div className="mt-1 flex justify-between border-t pt-1.5 text-base font-bold">
                            <span>মোট</span>
                            <span className="text-primary">{bnTaka(total)}</span>
                          </div>
                        </div>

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
                        className="w-full min-h-[52px] rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-bangla font-bold text-lg touch-manipulation"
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
