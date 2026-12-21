import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { CartItem } from '@/contexts/CartContext';
export interface DuplicateProduct {
  productName: string;
  orderNumber: string;
  status: string;
  warningType: 'active' | 'cancelled';
}

const STATUS_BENGALI: Record<string, string> = {
  pending: 'পেন্ডিং',
  confirmed: 'কনফার্মড',
  processing: 'প্রসেসিং',
  packed: 'প্যাক করা হয়েছে',
  shipped: 'শিপিং চলছে',
  shipping: 'শিপিং চলছে',
  cancelled: 'ক্যান্সেলড',
  returned: 'রিটার্নড',
  partial_delivered: 'আংশিক ডেলিভারি',
};

export const getStatusBengali = (status: string) =>
  STATUS_BENGALI[status] || status;

const phoneIsValid = (phone: string) => /^(?:\+?880|0)?1[3-9]\d{8}$/.test(phone);

export const useDuplicateOrderCheck = (phone: string, cartItems: CartItem[]) => {
  const [duplicateProducts, setDuplicateProducts] = useState<DuplicateProduct[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);

    if (!phone || !phoneIsValid(phone) || cartItems.length === 0) {
      setDuplicateProducts([]);
      return;
    }

    const cartProductIds = [...new Set(cartItems.map((item) => item.productId))];

    timerRef.current = setTimeout(async () => {
      setIsChecking(true);
      try {
        const { data, error } = await supabase.functions.invoke('check-duplicate-order', {
          body: { phone, product_ids: cartProductIds },
        });
        setDuplicateProducts(error ? [] : (data?.duplicates || []) as DuplicateProduct[]);
      } catch {
        setDuplicateProducts([]);
      } finally {
        setIsChecking(false);
      }
    }, 600);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [phone, cartItems]);

  return { duplicateProducts, isChecking };
};
