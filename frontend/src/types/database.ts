export type AgeSize = '0-1' | '1-2' | '2-3' | '3-4' | '4-5' | '5-6' | '6-8' | '8-10' | '10-12';

export interface ProductSpecification {
  id: string;
  product_id: string;
  spec_key: string;
  spec_value: string;
  sort_order: number;
  created_at: string;
}
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'returned' | 'partial_delivered' | 'abandoned';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type ShippingZone = 'inside_dhaka' | 'outside_dhaka';
export type AdvancePaymentStatus = 'not_required' | 'pending' | 'paid' | 'failed';
export type CategoryType = 'gender' | 'product_type' | 'season' | 'occasion';

export interface Category {
  id: string;
  name_en: string;
  slug: string;
  type: CategoryType;
  parent_id: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  seo_title?: string | null;
  seo_description?: string | null;
  short_description?: string | null;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface Product {
  id: string;
  name_en: string;
  slug: string;
  description_en: string | null;
  /** Rich editor HTML; empty → product page falls back to description_en. */
  description_html?: string | null;
  short_description?: string | null;
  price: number;
  cost_price: number | null;
  /** Packaging & other cost per piece (staff only). */
  extra_cost?: number | null;
  compare_price: number | null;
  sku: string | null;
  video_url: string | null;
  is_active: boolean;
  is_featured: boolean;
  free_shipping?: boolean;
  brand_id: string | null;
  created_at: string;
  updated_at: string;
  /** Real end of the price offer; "limited offer" and the countdown show only while it is in the future. */
  offer_ends_at?: string | null;
  /** Short warranty promise, e.g. "স্টেইনলেস স্টিলে মরিচা ধরলে লাইফটাইম গ্যারান্টি". */
  warranty_text?: string | null;
  warranty_terms?: string | null;
  faqs?: { q: string; a: string }[] | null;
  highlights?: string[] | null;
  quantity_tiers?: { qty: number; price: number }[] | null;
  cross_sell_ids?: string[] | null;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  alt_text: string | null;
  sort_order: number;
  created_at: string;
}


export interface Size {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Color {
  id: string;
  name: string;
  hex_code: string;
  is_active: boolean;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sku_suffix: string | null;
  image_url: string | null;
  /** Own price for this pack/size; null = the product's price. */
  price?: number | null;
  compare_price?: number | null;
  /** Shipping weight of one unit in grams. */
  weight_g?: number | null;
  created_at: string;
  size?: Size | null;
  color?: Color | null;
}

export interface ProductWithDetails extends Product {
  images: ProductImage[];
  categories: Category[];
  variants?: ProductVariant[];
  specifications?: ProductSpecification[];
  brand?: Pick<Brand, 'id' | 'name' | 'slug'> | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  area: string | null;
  ip_address: string | null;
  risk_score: number;
  is_blocked: boolean;
  block_reason: string | null;
  notes: string | null;
  total_orders: number;
  successful_orders: number;
  cancelled_orders: number;
  is_deleted: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  shipping_zone: ShippingZone;
  shipping_cost: number;
  subtotal: number;
  total: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  notes: string | null;
  admin_notes: string | null;
  assigned_to?: string | null;
  assigned_name?: string | null;
  assigned_at?: string | null;
  first_contact_at?: string | null;
  risk_score: number;
  is_flagged: boolean;
  courier_id: string | null;
  consignment_id: string | null;
  booking_status?: string | null;
  call_status?: string | null;
  follow_up_at?: string | null;
  call_attempt_count?: number | null;
  cancel_reason?: string | null;
  cancel_note?: string | null;
  /** Local: when the courier picked the parcel up (stock left the warehouse). */
  stock_out_at?: string | null;
  tracking_code: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  requires_advance_payment: boolean;
  advance_payment_status: AdvancePaymentStatus;
  advance_payment_amount: number | null;
  payment_transaction_id: string | null;
  discount_amount: number | null;
  discount_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  product_price: number;
  size: string;
  color: string | null;
  quantity: number;
  total: number;
  created_at: string;
}

export interface Banner {
  id: string;
  title_en: string | null;
  subtitle_en: string | null;
  image_url: string;
  /** Optional phone-sized image (local column); phones show it instead of image_url. */
  mobile_image_url?: string | null;
  link_url: string | null;
  /** Where it shows: home_hero (the slider, default), home_strip, home_strip_2 (home page banner rows). */
  placement?: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SiteSettings {
  id: string;
  key: string;
  value: Record<string, unknown>;
  updated_at: string;
}

export interface ShippingRates {
  inside_dhaka: number;
  outside_dhaka: number;
  /** Master switch for free delivery (default on). Off: every order pays the zone rate. */
  free_delivery_enabled?: boolean;
}

export interface SiteInfo {
  name_en: string;
  name_bn?: string;
  phone: string;
  email: string;
  address: string;
  logo_url?: string;
  header_logo_url?: string;
  footer_logo_url?: string;
  square_logo_url?: string;
  header_logo_height?: number;
  footer_logo_height?: number;
  favicon_url?: string;
}
