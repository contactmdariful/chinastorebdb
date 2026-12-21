import { createStableContext } from '@/lib/stableContext';
import React, { useContext, ReactNode } from 'react';

interface LanguageContextType {
  language: 'en';
  t: (key: string) => string;
}

const translations: Record<string, string> = {
  // Header
  'nav.home': 'Home',
  'nav.shop': 'Shop',
  'nav.categories': 'Categories',
  'nav.contact': 'Contact',
  'nav.search': 'Search...',
  
  // Homepage
  'home.featured': 'Featured Products',
  'home.newArrivals': 'New Arrivals',
  'home.shopByCategory': 'Shop by Category',
  'home.bestSelling': 'Best Selling',
  
  // Product
  'product.buyNow': 'Buy Now',
  'product.addToCart': 'Add to Cart',
  'product.selectSize': 'Select Size',
  'product.inStock': 'In Stock',
  'product.outOfStock': 'Out of Stock',
  'product.years': 'years',
  'product.description': 'Description',
  'product.sizeGuide': 'Size Guide',
  'product.shippingInfo': 'Shipping Info',
  'product.returnPolicy': 'Return Policy',
  'product.relatedProducts': 'Related Products',
  'product.share': 'Share',
  'product.sku': 'SKU',
  'product.quantity': 'Quantity',
  
  // Checkout
  'checkout.title': 'Checkout',
  'checkout.customerInfo': 'Customer Information',
  'checkout.fullName': 'Full Name',
  'checkout.phone': 'Mobile Number',
  'checkout.address': 'Full Address',
  'checkout.shipping': 'Shipping',
  'checkout.insideDhaka': 'Inside Dhaka',
  'checkout.outsideDhaka': 'Outside Dhaka',
  'checkout.payment': 'Payment',
  'checkout.cod': 'Cash on Delivery',
  'checkout.orderSummary': 'অর্ডার সারাংশ',
  'checkout.subtotal': 'সাবটোটাল',
  'checkout.shippingCost': 'ডেলিভারি চার্জ',
  'checkout.total': 'মোট',
  'checkout.placeOrder': 'অর্ডার নিশ্চিত করুন',
  'checkout.orderSuccess': 'Order Placed Successfully!',
  'checkout.orderNumber': 'Order Number',
  
  // Trust indicators
  'trust.cod': 'Cash on Delivery',
  'trust.fastDelivery': 'Fast Delivery',
  'trust.support': '24/7 Support',
  'trust.quality': 'Premium Quality',
  
  // Footer
  'footer.about': 'About Us',
  'footer.policies': 'Policies',
  'footer.privacy': 'Privacy Policy',
  'footer.returns': 'Return Policy',
  'footer.terms': 'Terms & Conditions',
  'footer.contact': 'Contact Us',
  'footer.followUs': 'Follow Us',
  'footer.rights': 'All rights reserved',
  
  // Common
  'common.taka': '৳',
  'common.viewAll': 'View All',
  'common.loading': 'Loading...',
  'common.error': 'An error occurred',
  'common.noProducts': 'No products found',
  
  // Filters
  'filter.all': 'All',
  'filter.gender': 'Gender',
  'filter.age': 'Age',
  'filter.season': 'Season',
  'filter.occasion': 'Occasion',
  'filter.type': 'Type',
};

const LanguageContext = createStableContext<LanguageContextType | undefined>('LanguageContext', undefined);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const language = 'en' as const;

  const t = (key: string): string => {
    return translations[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
