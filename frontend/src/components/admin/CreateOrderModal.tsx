import { useState, useMemo, useEffect } from 'react';
import { lookupCustomer, phoneKey } from '@/lib/customerLookup';
import { adminThumbUrl } from '@/lib/adminThumb';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { CHANNEL_LABEL, MANUAL_CHANNELS } from '@/lib/orderSource';
import { useShippingRates } from '@/hooks/useSettings';
import { ShippingZone } from '@/types/database';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Search, Plus, Minus, Trash2, Package, Loader2, Tag, X } from 'lucide-react';
import ApplyDiscountModal from './ApplyDiscountModal';
import { manualOrderTotals } from '@/lib/adminShipping';
import { createManualOrder } from '@/lib/adminCreateOrder';
import { withProductCosts } from '@/lib/productCosts';
import { isValidBdPhone, toLocalPhone, toServerPhone } from '@/lib/adminPhone';
import CustomerSuggestions from './CustomerSuggestions';
import type { CustomerHit } from '@/hooks/useCustomerLookup';

// Activate only after the reviewed admin_create_order migration is approved and applied.
const AUTHORITATIVE_MANUAL_ORDER_ENABLED = false;

/** What one unit of an order line costs: the pack's own price when it has one. */
const unitOf = (item: { product: { price: number }; variant: { price: number | null } }) => item.variant.price ?? item.product.price;

interface CreateOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface VariantInfo {
  id: string;
  size_name: string;
  /** The pack / size's own price; null = the product's price. */
  price: number | null;
  color_name?: string;
  color_hex?: string;
  stock: number;
}

interface ProductData {
  id: string;
  name_en: string;
  price: number;
  free_shipping: boolean;
  cost_price: number | null;
  sku: string | null;
  image_url: string | null;
  variants: VariantInfo[];
}

interface OrderItemData {
  product: ProductData;
  variant: VariantInfo;
  quantity: number;
}

const CreateOrderModal = ({ open, onOpenChange }: CreateOrderModalProps) => {
  const queryClient = useQueryClient();
  const { data: shippingRates } = useShippingRates();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  // Which box the saved-customer suggestions belong to, and whether the details came from a saved customer.
  const [lookupField, setLookupField] = useState<'phone' | 'name' | null>(null);
  const [pickedCustomer, setPickedCustomer] = useState<{ name: string; orders: number; blocked: boolean; delivered?: number; failed?: number } | null>(null);
  const [notes, setNotes] = useState('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [discountNote, setDiscountNote] = useState('');
  const [shippingZone, setShippingZone] = useState<ShippingZone | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItemData[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductData | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<VariantInfo | null>(null);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  // Facebook attribution fields
  const [fbClickId, setFbClickId] = useState('');
  const [fbSource, setFbSource] = useState('');
  const [channel, setChannel] = useState('');
  const [fbp, setFbp] = useState('');
  const [fbc, setFbc] = useState('');
  // Fetch products with variants
  const { data: products, isLoading: productsLoading } = useQuery({
    queryKey: ['admin-products-for-order'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select(`
          id, name_en, price, sku, free_shipping,
          images:product_images(image_url, sort_order),
          variants:product_variants(
            id, stock, price,
            size:sizes(id, name),
            color:colors(id, name, hex_code)
          )
        `)
        .eq('is_active', true)
        .order('name_en', { ascending: true });

      if (error) throw error;
      // Purchase cost is staff-only and comes from staff_product_costs().
      const withCosts = await withProductCosts((data || []) as Array<{ id: string }>);

      return withCosts.map((p: any) => ({
        id: p.id,
        name_en: p.name_en,
        price: p.price,
        free_shipping: p.free_shipping === true,
        cost_price: p.cost_price,
        sku: p.sku,
        image_url: p.images?.sort((a: any, b: any) => a.sort_order - b.sort_order)?.[0]?.image_url || null,
        variants: (p.variants || [])
          .filter((v: any) => v.stock > 0)
          .map((v: any) => ({
            id: v.id,
            size_name: v.size?.name || '',
            price: v.price != null && Number(v.price) > 0 ? Number(v.price) : null,
            color_name: v.color?.name || undefined,
            color_hex: v.color?.hex_code || undefined,
            stock: v.stock,
          })),
      })) as ProductData[];
    },
    enabled: open,
  });

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    const withStock = products.filter(p => p.variants.length > 0);
    if (!productSearch) return withStock;
    const s = productSearch.toLowerCase();
    return withStock.filter(p => p.name_en.toLowerCase().includes(s) || p.sku?.toLowerCase().includes(s));
  }, [products, productSearch]);

  const { subtotal, shippingCost, validDiscount, total, freeShipping } = manualOrderTotals(orderItems, shippingZone, shippingRates, discountAmount);

  const createOrderMutation = useMutation({
    mutationFn: async () => {
      if (!customerName.trim()) throw new Error('Customer name is required');
      if (!isValidBdPhone(customerPhone)) throw new Error('Invalid phone number');
      if (!customerAddress.trim()) throw new Error('Address is required');
      if (!shippingZone) throw new Error('Please select a shipping zone');
      if (orderItems.length === 0) throw new Error('Add at least one product');
      if (!channel) throw new Error('Choose where this order came from');

      if (AUTHORITATIVE_MANUAL_ORDER_ENABLED) {
        return createManualOrder({
          name: customerName.trim(), phone: toServerPhone(customerPhone) as string, address: customerAddress.trim(),
          shipping_zone: shippingZone, discount_amount: discountAmount,
          discount_note: discountNote.trim() || null, notes: notes.trim() || null,
          fb_click_id: fbClickId.trim() || null, fb_source: fbSource || null, src_channel: channel,
          fbp: fbp.trim() || null, fbc: fbc.trim() || null,
          items: orderItems.map(item => ({ product_id: item.product.id, variant_id: item.variant.id, quantity: item.quantity })),
        });
      }

      const formattedPhone = toServerPhone(customerPhone) as string;

      const { data: existingCustomer } = await supabase
        .from('customers')
        .select('id')
        .eq('phone', formattedPhone)
        .maybeSingle();

      let customerId = existingCustomer?.id;

      if (!customerId) {
        const { data: newCustomer, error: customerError } = await supabase
          .from('customers')
          .insert({ name: customerName.trim(), phone: formattedPhone, address: customerAddress.trim() })
          .select('id')
          .single();
        if (customerError) throw customerError;
        customerId = newCustomer.id;
      }

      const { data: order, error: orderError } = await supabase
        .from('orders')
        .insert({
          // The shared BEFORE INSERT trigger assigns the next number under a
          // transaction lock, just like checkout. Never generate one here.
          order_number: null,
          customer_id: customerId,
          customer_name: customerName.trim(),
          customer_phone: formattedPhone,
          customer_address: customerAddress.trim(),
          shipping_zone: shippingZone,
          shipping_cost: shippingCost,
          subtotal,
          total,
          discount_amount: validDiscount || null,
          discount_note: discountNote.trim() || null,
          notes: notes.trim() || null,
          status: 'pending',
          // Nothing reserved yet: admin_reserve_order_stock reserves every line at once and clears this.
          stock_released_at: new Date().toISOString(),
          src_channel: channel,
          fb_click_id: fbClickId.trim() || null,
          fb_source: fbSource || null,
          fbp: fbp.trim() || null,
          fbc: fbc.trim() || null,
        } as any)
        .select('id, order_number')
        .single();

      if (orderError) throw orderError;

      for (const item of orderItems) {
        const { error: itemError } = await supabase
          .from('order_items')
          .insert({
            order_id: order.id,
            product_id: item.product.id,
            product_name: item.product.name_en,
            product_price: unitOf(item),
            quantity: item.quantity,
            size: item.variant.size_name || null,
            color: item.variant.color_name || null,
            total: unitOf(item) * item.quantity,
            cost_price: item.product.cost_price || null,
          });
        if (itemError) throw itemError;
      }

      const { error: stockError } = await supabase.rpc('admin_reserve_order_stock' as never, { _order_id: order.id } as never);
      if (stockError) {
        // Not enough stock: the half-made order goes to Trash (it reserves nothing).
        await supabase.from('orders').update({ is_deleted: true }).eq('id', order.id);
        throw stockError;
      }

      await supabase
        .from('customers')
        .update({ total_orders: (existingCustomer ? 1 : 0) + 1 })
        .eq('id', customerId);

      return order;
    },
    onSuccess: (order) => {
      toast.success(`Order #${order.order_number} created successfully`);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-products-for-order'] });
      resetForm();
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resetForm = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setNotes('');
    setDiscountAmount(0);
    setDiscountNote('');
    setShippingZone(null);
    setOrderItems([]);
    setProductSearch('');
    setSelectedProduct(null);
    setSelectedVariant(null);
    setFbClickId('');
    setFbSource('');
    setChannel('');
    setFbp('');
    setFbc('');
  };

  const handleAddItem = (product: ProductData, variant: VariantInfo) => {
    const existingIndex = orderItems.findIndex(
      item => item.product.id === product.id && item.variant.id === variant.id
    );

    if (existingIndex >= 0) {
      const updated = [...orderItems];
      const newQty = updated[existingIndex].quantity + 1;
      if (newQty > variant.stock) { toast.error('Not enough stock'); return; }
      updated[existingIndex].quantity = newQty;
      setOrderItems(updated);
    } else {
      setOrderItems([...orderItems, { product, variant, quantity: 1 }]);
    }
    setSelectedProduct(null);
    setSelectedVariant(null);
  };

  const handleUpdateQuantity = (index: number, delta: number) => {
    const updated = [...orderItems];
    const item = updated[index];
    const newQty = item.quantity + delta;
    if (newQty < 1 || newQty > item.variant.stock) return;
    updated[index].quantity = newQty;
    setOrderItems(updated);
  };

  const handleRemoveItem = (index: number) => {
    setOrderItems(orderItems.filter((_, i) => i !== index));
  };

  // A full number typed (or picked): look the customer up from their real orders and fill in what is still empty.
  const typedKey = phoneKey(customerPhone);
  useEffect(() => {
    if (!open || !typedKey) return;
    let cancelled = false;
    lookupCustomer('0' + typedKey).then((r) => {
      if (cancelled || !r.found) return;
      if (r.name) setCustomerName((v) => (v.trim() ? v : r.name as string));
      if (r.address) setCustomerAddress((v) => (v.trim() ? v : r.address as string));
      if (r.shipping_zone === 'inside_dhaka' || r.shipping_zone === 'outside_dhaka') setShippingZone((z) => z ?? (r.shipping_zone as ShippingZone));
      setPickedCustomer({ name: r.name || '', orders: r.counts.orders, blocked: r.blocked, delivered: r.counts.delivered, failed: r.counts.failed });
    }).catch(() => { /* the form still works by hand */ });
    return () => { cancelled = true; };
  }, [typedKey, open]);

  const pickCustomer = (c: CustomerHit) => {
    setCustomerName(c.name);
    setCustomerPhone(toLocalPhone(c.phone) || c.phone);
    if (c.address) setCustomerAddress(c.address);
    setPickedCustomer({ name: c.name, orders: c.total_orders, blocked: c.is_blocked });
    setLookupField(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Create New Order</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-1">
            {/* Left Column */}
            <div className="space-y-4">
              {/* Customer Info */}
              <div className="space-y-3">
                <h3 className="font-semibold text-sm">Customer Information</h3>
                <div className="space-y-2">
                  <Label>Phone * <span className="font-normal text-muted-foreground">(01… বা 8801… দুটোই চলবে)</span></Label>
                  <Input
                    value={customerPhone}
                    onChange={(e) => { setCustomerPhone(e.target.value); setLookupField('phone'); setPickedCustomer(null); }}
                    onFocus={() => setLookupField('phone')}
                    onBlur={() => setLookupField((f) => (f === 'phone' ? null : f))}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    autoComplete="off"
                  />
                  <CustomerSuggestions term={customerPhone} open={lookupField === 'phone'} onPick={pickCustomer} />
                </div>
                <div className="space-y-2">
                  <Label>Name * <span className="font-normal text-muted-foreground">(নাম বা নম্বর লিখলে পুরাতন কাস্টমার খুঁজে দেবে)</span></Label>
                  <Input
                    value={customerName}
                    onChange={(e) => { setCustomerName(e.target.value); setLookupField('name'); setPickedCustomer(null); }}
                    onFocus={() => setLookupField('name')}
                    onBlur={() => setLookupField((f) => (f === 'name' ? null : f))}
                    placeholder="Customer name"
                    autoComplete="off"
                  />
                  <CustomerSuggestions term={customerName} open={lookupField === 'name'} onPick={pickCustomer} />
                  {pickedCustomer && (
                    <p className={`text-xs font-medium ${pickedCustomer.blocked ? 'text-destructive' : 'text-emerald-700'}`} data-testid="picked-customer-note">
                      {pickedCustomer.blocked ? 'ব্লকড কাস্টমার — সাবধান। ' : pickedCustomer.orders > 0 ? 'পুরাতন কাস্টমার। ' : 'আগে চেকআউট করেছিল। '}আগের অর্ডার: {pickedCustomer.orders}টি{pickedCustomer.delivered !== undefined ? ` (ডেলিভারি ${pickedCustomer.delivered}, বাতিল/ফেরত ${pickedCustomer.failed ?? 0})` : ''}। নাম ও ঠিকানা আপনা-আপনি বসেছে।
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Address *</Label>
                  <Textarea value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="Full delivery address" rows={2} />
                </div>
                <div className="space-y-2">
                  <Label>Notes</Label>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Order notes" rows={2} />
                </div>
              </div>

              <div className="space-y-1">
                <Label>Order came from *</Label>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Order came from">
                  {MANUAL_CHANNELS.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={channel === c} onClick={() => setChannel(c)}
                      className={`rounded-full border px-3 py-1 text-xs ${channel === c ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>{CHANNEL_LABEL[c]}</button>
                  ))}
                </div>
              </div>

              {/* Facebook Attribution (Optional) */}
              <div className="space-y-3">
                <h3 className="font-semibold text-sm">Facebook Attribution (Optional)</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Source</Label>
                    <select
                      value={fbSource}
                      onChange={(e) => setFbSource(e.target.value)}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">Select...</option>
                      <option value="facebook">Facebook</option>
                      <option value="instagram">Instagram</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="manual">Manual</option>
                      <option value="organic">Organic</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Facebook Click ID (fbclid)</Label>
                    <Input value={fbClickId} onChange={(e) => setFbClickId(e.target.value)} placeholder="fbclid..." className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">fbp</Label>
                    <Input value={fbp} onChange={(e) => setFbp(e.target.value)} placeholder="fb.1.xxx" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">fbc</Label>
                    <Input value={fbc} onChange={(e) => setFbc(e.target.value)} placeholder="fb.1.xxx" className="h-9 text-xs" />
                  </div>
                </div>
              </div>

              {/* Shipping Zone */}
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Shipping Zone</h3>
                <RadioGroup value={shippingZone || ''} onValueChange={(v) => setShippingZone(v as ShippingZone)}>
                  <div className="flex gap-3">
                    <div className="flex-1 flex items-center justify-between p-2.5 border rounded-lg">
                      <div className="flex items-center gap-2">
                        <RadioGroupItem value="inside_dhaka" id="cz_inside" />
                        <Label htmlFor="cz_inside" className="text-sm">Inside Dhaka</Label>
                      </div>
                      <span className="text-sm font-medium">৳{freeShipping ? 0 : shippingRates?.inside_dhaka ?? 60}</span>
                    </div>
                    <div className="flex-1 flex items-center justify-between p-2.5 border rounded-lg">
                      <div className="flex items-center gap-2">
                        <RadioGroupItem value="outside_dhaka" id="cz_outside" />
                        <Label htmlFor="cz_outside" className="text-sm">Outside Dhaka</Label>
                      </div>
                      <span className="text-sm font-medium">৳{freeShipping ? 0 : shippingRates?.outside_dhaka ?? 120}</span>
                    </div>
                  </div>
                </RadioGroup>
              </div>

              {/* Products */}
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Add Products</h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Search products..." className="pl-10" />
                </div>

                <ScrollArea className="h-52 border rounded-lg">
                  {productsLoading ? (
                    <div className="flex items-center justify-center h-full p-8">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                  ) : filteredProducts.length === 0 ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">No products found</div>
                  ) : (
                    <div className="p-1.5 space-y-1">
                      {filteredProducts.map((product) => (
                        <div key={product.id}>
                          <div
                            onClick={() => setSelectedProduct(selectedProduct?.id === product.id ? null : product)}
                            className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer hover:bg-muted transition-colors ${selectedProduct?.id === product.id ? 'bg-primary/10 ring-1 ring-primary/30' : ''}`}
                          >
                            {product.image_url ? (
                              <img src={adminThumbUrl(product.image_url, 36)} alt={product.name_en} loading="lazy" decoding="async" className="w-9 h-9 object-cover rounded" />
                            ) : (
                              <div className="w-9 h-9 bg-muted rounded flex items-center justify-center">
                                <Package className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm truncate">{product.name_en}</p>
                              <p className="text-xs text-muted-foreground">৳{product.price} · {product.variants.length} variants</p>
                            </div>
                          </div>

                          {/* Inline variant selection */}
                          {selectedProduct?.id === product.id && (
                            <div className="ml-11 mt-1 mb-2 flex flex-wrap gap-1.5">
                              {product.variants.map((v) => (
                                <Button
                                  key={v.id}
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs gap-1"
                                  onClick={(e) => { e.stopPropagation(); handleAddItem(product, v); }}
                                >
                                  {v.color_hex && (
                                    <span className="w-3 h-3 rounded-full border" style={{ backgroundColor: v.color_hex }} />
                                  )}
                                  {[v.size_name, v.color_name].filter(Boolean).join(' · ') || 'Standard'}
                                  {v.price != null && <span className="opacity-80">৳{v.price}</span>}
                                  <span className="opacity-60">({v.stock})</span>
                                  <Plus className="h-3 w-3 ml-0.5" />
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>

            {/* Right Column */}
            <div className="space-y-4">
              <div className="space-y-2">
                <h3 className="font-semibold text-sm">Order Items ({orderItems.length})</h3>
                {orderItems.length === 0 ? (
                  <div className="p-6 border rounded-lg text-center text-muted-foreground">
                    <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No items added yet</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {orderItems.map((item, index) => (
                      <div key={`${item.variant.id}`} className="flex items-center gap-2.5 p-2.5 border rounded-lg">
                        {item.product.image_url ? (
                          <img src={adminThumbUrl(item.product.image_url, 40)} alt={item.product.name_en} loading="lazy" decoding="async" className="w-10 h-10 object-cover rounded" />
                        ) : (
                          <div className="w-10 h-10 bg-muted rounded flex items-center justify-center">
                            <Package className="h-5 w-5 text-muted-foreground" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{item.product.name_en}</p>
                          <p className="text-xs text-muted-foreground">
                            {[item.variant.size_name, item.variant.color_name].filter(Boolean).join(' · ') || 'Standard'} | ৳{unitOf(item)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handleUpdateQuantity(index, -1)} disabled={item.quantity <= 1}>
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-6 text-center text-sm">{item.quantity}</span>
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handleUpdateQuantity(index, 1)}>
                            <Plus className="h-3 w-3" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleRemoveItem(index)}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Summary */}
              <div className="p-3 border rounded-lg space-y-2">
                <h3 className="font-semibold text-sm">Order Summary</h3>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>৳{subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Shipping</span>
                    <span>৳{shippingCost}</span>
                  </div>
                  {/* Discount */}
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Discount</span>
                    {validDiscount > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-green-600 font-medium">-৳{validDiscount}</span>
                        <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => setDiscountModalOpen(true)}>
                          <Tag className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-5 w-5 text-destructive" onClick={() => { setDiscountAmount(0); setDiscountNote(''); }}>
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setDiscountModalOpen(true)}>
                        <Tag className="h-3 w-3" /> Apply
                      </Button>
                    )}
                  </div>
                  {discountNote && validDiscount > 0 && (
                    <p className="text-xs text-muted-foreground italic pl-1">{discountNote}</p>
                  )}
                  <Separator />
                  <div className="flex justify-between font-semibold">
                    <span>Total</span>
                    <span className="text-primary">৳{total}</span>
                  </div>
                </div>
              </div>

              <Button
                onClick={() => createOrderMutation.mutate()}
                disabled={createOrderMutation.isPending || orderItems.length === 0}
                className="w-full h-11"
              >
                {createOrderMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creating Order...</>
                ) : (
                  'Create Order'
                )}
              </Button>
            </div>
          </div>
        </div>

        <ApplyDiscountModal
          independentDelivery
          open={discountModalOpen}
          onOpenChange={setDiscountModalOpen}
          subtotal={subtotal}
          shippingCost={shippingCost}
          currentDiscount={discountAmount}
          currentNote={discountNote}
          onApply={(amt, note) => { setDiscountAmount(amt); setDiscountNote(note); }}
        />
      </DialogContent>
    </Dialog>
  );
};

export default CreateOrderModal;
