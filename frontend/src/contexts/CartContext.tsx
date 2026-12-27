import { createStableContext } from '@/lib/stableContext';
import React, { useContext, useState, ReactNode, useCallback, useEffect, useRef } from 'react';
import { trackMetaEvent } from '@/lib/metaPixel';
import { trackAd } from '@/lib/trackingHub';
import { applyCartAddition } from '@/lib/cartAddition';
import { lineTotal, normalizeTiers } from '@/lib/quantityTiers';
import { pickVariant, type OptionVariant } from '@/lib/variantOptions';
import { supabase } from '@/integrations/supabase/client';
import { useSiteSetting } from '@/hooks/useSiteSettingsAll';

export interface CartItem {
  productId: string;
  productName: string;
  price: number;
  /** Regular (struck-out) price of one item, when the product has one above its price. Display only. */
  comparePrice?: number | null;
  size?: string;
  color?: string;
  colorHex?: string;
  quantity: number;
  imageUrl?: string;
  /** Quantity offer of the product ("2 or more: each ৳X"); the line's unit price follows it. */
  tiers?: { qty: number; price: number }[];
}

interface CartContextType {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, size?: string, color?: string) => void;
  updateQuantity: (productId: string, size: string | undefined, quantity: number, color?: string) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getItemCount: () => number;
  // Checkout modal state
  isCheckoutOpen: boolean;
  setCheckoutOpen: (open: boolean) => void;
  // Single-quantity mode flag (read by UI)
  singleQuantityMode: boolean;
  // Legacy support
  item: CartItem | null;
  setItem: (item: CartItem | null) => void;
}

const CartContext = createStableContext<CartContextType | undefined>('CartContext', undefined);

const CART_STORAGE_KEY = 'mf_cart_v1';

const isValidCartItem = (item: any): item is CartItem => {
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof item.productId === 'string' &&
    typeof item.productName === 'string' &&
    typeof item.price === 'number' &&
    typeof item.quantity === 'number' &&
    item.quantity > 0
  );
};

const loadCartFromStorage = (): CartItem[] => {
  try {
    const stored = localStorage.getItem(CART_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidCartItem);
  } catch {
    return [];
  }
};

const saveCartToStorage = (items: CartItem[]): void => {
  try {
    if (items.length === 0) {
      localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
  } catch {}
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, commitItems] = useState<CartItem[]>(() => loadCartFromStorage());
  const itemsRef = useRef(items);
  const additions = useRef<Array<{item:CartItem;added:number}>>([]);
  const setItems = useCallback((value:CartItem[]|((items:CartItem[])=>CartItem[])) => {
    const next = typeof value==='function'?value(itemsRef.current):value;
    itemsRef.current=next;commitItems(next);
  },[]);
  useEffect(()=>{
    const events=additions.current.splice(0);
    for(const {item,added} of events){void trackMetaEvent('AddToCart',{
      content_ids:[item.productId],value:item.price*added,currency:'BDT',num_items:added,
    });
    trackAd('add_to_cart',{value:item.price*added,items:[{id:item.productId,name:item.productName,price:item.price,quantity:added}]});}
  },[items]);
  const [isCheckoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    saveCartToStorage(items);
  }, [items]);

  // A cart saved in this browser days ago keeps the price, name and image of that day. Refresh them
  // from the store (and drop products no longer sold) so the cart and checkout always show today's
  // price. The order total itself is always computed on the server from the product's current price.
  const refreshedFor = useRef('');
  const productKey = [...new Set(items.map((i) => i.productId))].sort().join(',');
  useEffect(() => {
    if (!productKey || refreshedFor.current === productKey) return;
    refreshedFor.current = productKey;
    void (async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id,name_en,price,compare_price,is_active,quantity_tiers,product_images(image_url,sort_order),product_variants(price,compare_price,stock,size:sizes(name),color:colors(name))')
        .in('id', productKey.split(','));
      if (error || !Array.isArray(data)) return;
      type Row = { id: string; name_en: string | null; price: number | string; compare_price?: number | string | null; is_active: boolean | null; quantity_tiers?: unknown; product_variants?: OptionVariant[] | null; product_images?: { image_url: string | null; sort_order: number | null }[] | null };
      const byId = new Map((data as unknown as Row[]).map((p) => [p.id, p]));
      setItems((current) => {
        let changed = false;
        const next = current.flatMap((item) => {
          const p = byId.get(item.productId);
          if (!p || p.is_active === false) { changed = true; return []; }
          // A pack / size with its own price keeps that price (and no "buy more" tiers).
          const variant = pickVariant(p.product_variants ?? [], item.size, item.color);
          const own = !!variant && variant.price != null && Number(variant.price) > 0;
          const price = own ? Number(variant!.price) : Number(p.price);
          const firstImage = [...(p.product_images || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]?.image_url || undefined;
          const staleImage = !item.imageUrl || /\.supabase\.co\//.test(item.imageUrl);
          const updated = {
            ...item,
            price: Number.isFinite(price) ? price : item.price,
            comparePrice: own
              ? (variant!.compare_price != null && Number(variant!.compare_price) > price ? Number(variant!.compare_price) : null)
              : p.compare_price == null ? null : Number(p.compare_price),
            tiers: own ? [] : normalizeTiers(p.quantity_tiers),
            productName: p.name_en || item.productName,
            imageUrl: staleImage && firstImage ? firstImage : item.imageUrl,
          };
          if (JSON.stringify(updated.tiers) !== JSON.stringify(item.tiers ?? [])) changed = true;
          if (updated.price !== item.price || (updated.comparePrice ?? null) !== (item.comparePrice ?? null) || updated.productName !== item.productName || updated.imageUrl !== item.imageUrl) changed = true;
          return [updated];
        });
        return changed ? next : current;
      });
    })();
  }, [productKey, setItems]);

  // Single-quantity flag now derives from the shared site_settings query —
  // no dedicated Supabase call. See ROOT_CAUSE_PERFORMANCE_REPORT.md §7.
  const { data: singleQuantityMode = false } = useSiteSetting<boolean>(
    'single_quantity_mode',
    false,
    (raw) => {
      const v = raw as any;
      return !!(v && typeof v === 'object' && v.enabled === true);
    },
  );

  const addItem = useCallback((newItem:CartItem)=>{
    const result=applyCartAddition(itemsRef.current,newItem,singleQuantityMode);
    if(!result.added)return;
    additions.current.push({item:newItem,added:result.added});
    setItems(result.items);
  },[singleQuantityMode,setItems]);

  const removeItem = useCallback((productId: string, size?: string, color?: string) => {
    setItems(currentItems =>
      currentItems.filter(item => !(
        item.productId === productId &&
        item.size === size &&
        item.color === color
      ))
    );
  }, []);

  const updateQuantity = useCallback((productId: string, size: string | undefined, quantity: number, color?: string) => {
    if (quantity <= 0) {
      removeItem(productId, size, color);
      return;
    }

    const cappedQty = singleQuantityMode ? Math.min(1, quantity) : quantity;

    setItems(currentItems =>
      currentItems.map(item =>
        item.productId === productId && item.size === size && item.color === color
          ? { ...item, quantity: cappedQty }
          : item
      )
    );
  }, [removeItem, singleQuantityMode]);

  const clearCart = useCallback(() => {
    setItems([]);
    try { localStorage.removeItem(CART_STORAGE_KEY); } catch {}
  }, []);

  const getCartTotal = useCallback(() => {
    return items.reduce((total, item) => total + lineTotal(item), 0);
  }, [items]);

  const getItemCount = useCallback(() => {
    return items.reduce((count, item) => count + item.quantity, 0);
  }, [items]);

  const item = items.length > 0 ? items[0] : null;

  const setItem = useCallback((newItem: CartItem | null) => {
    if (newItem) {
      setItems([newItem]);
    } else {
      setItems([]);
    }
  }, []);

  return (
    <CartContext.Provider value={{
      items,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      getCartTotal,
      getItemCount,
      isCheckoutOpen,
      setCheckoutOpen,
      singleQuantityMode,
      item,
      setItem
    }}>
      {children}
    </CartContext.Provider>
  );
};

const EMPTY_CART: CartContextType = {
  items: [],
  addItem: () => {},
  removeItem: () => {},
  updateQuantity: () => {},
  clearCart: () => {},
  getCartTotal: () => 0,
  getItemCount: () => 0,
  isCheckoutOpen: false,
  setCheckoutOpen: () => {},
  singleQuantityMode: false,
  item: null,
  setItem: () => {},
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    console.warn('useCart called outside CartProvider (likely HMR), returning defaults');
    return EMPTY_CART;
  }
  return context;
};
