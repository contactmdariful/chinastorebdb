import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Banner, SiteSettings, ShippingRates, SiteInfo } from '@/types/database';
import {
  useSiteSetting,
  useInvalidateSiteSettings,
  SITE_SETTINGS_QUERY_KEY,
} from './useSiteSettingsAll';
import { viaBoot } from '@/lib/storefrontBoot';

// Config-style data changes rarely; keep it warm across route changes to
// cut repeated network requests. `RouteChangeRefresh` still invalidates on
// navigation, but a positive staleTime prevents a hard refetch when the
// cached value is fresh.
const CONFIG_STALE_MS = 5 * 60_000;
const CONFIG_GC_MS = 30 * 60_000;

// Banners live in their own table (not site_settings), so this stays as its
// own query. It's already prerender-bootstrapped via __HOMEPAGE_BOOTSTRAP__.
export const useBanners = () => {
  return useQuery({
    queryKey: ['banners'],
    queryFn: () => viaBoot('banners', async () => {
      const { data, error } = await supabase
        .from('banners')
        .select('id, title_en, subtitle_en, image_url, mobile_image_url, link_url, placement, sort_order, is_active, created_at, updated_at')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      return data as Banner[];
    }),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnWindowFocus: false,
  });
};

// All hooks below now share the single `site-settings-all` query. Only ONE
// SELECT from site_settings ever runs per session.
export const DEFAULT_SHIPPING_RATES: Required<ShippingRates> = { inside_dhaka: 80, outside_dhaka: 130, free_delivery_enabled: true };

/** Zone rates and the free-delivery switch, with defaults (৳80 / ৳130, free delivery on). */
export function normalizeShippingRates(raw: unknown): Required<ShippingRates> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ShippingRates, unknown>>;
  const rate = (v: unknown, d: number) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) && n >= 0 ? n : d; };
  return {
    inside_dhaka: rate(r.inside_dhaka, DEFAULT_SHIPPING_RATES.inside_dhaka),
    outside_dhaka: rate(r.outside_dhaka, DEFAULT_SHIPPING_RATES.outside_dhaka),
    free_delivery_enabled: r.free_delivery_enabled !== false,
  };
}

export const useShippingRates = () =>
  useSiteSetting<Required<ShippingRates>>('shipping_rates', DEFAULT_SHIPPING_RATES, normalizeShippingRates);

/** Is delivery free for a product marked free shipping? Only while the master switch is on. */
export const useFreeDelivery = (productFreeShipping: boolean | null | undefined) => {
  const { data } = useShippingRates();
  return !!productFreeShipping && (data?.free_delivery_enabled ?? true);
};

export const useSiteInfo = () =>
  useSiteSetting<SiteInfo>(
    'site_info',
    {
      name_en: 'ChinaStoreBD',
      name_bn: 'জাবেলি',
      phone: '',
      email: '',
      address: '',
    } as SiteInfo,
    (raw) => raw as SiteInfo,
  );

export interface AdvancePaymentConfig {
  is_enabled: boolean;
  threshold_percentage: number;
  payment_type: 'shipping' | 'full';
}

export const useAdvancePaymentConfig = () =>
  useSiteSetting<AdvancePaymentConfig>(
    'advance_payment_config',
    {
      is_enabled: false,
      threshold_percentage: 60,
      payment_type: 'shipping',
    },
    (raw) => raw as AdvancePaymentConfig,
    { staleTime: 0 }, // legacy hook always fetched latest threshold
  );

export interface PaymentGatewayConfig {
  is_enabled: boolean;
  is_sandbox: boolean;
  uddoktapay_api_key: string;
  uddoktapay_api_url: string;
}

export const usePaymentGatewayConfig = () =>
  useSiteSetting<PaymentGatewayConfig>(
    'payment_gateway_public',
    {
      is_enabled: false,
      is_sandbox: true,
      uddoktapay_api_key: '',
      uddoktapay_api_url: 'https://sandbox.uddoktapay.com/api',
    },
    (raw) => raw as PaymentGatewayConfig,
  );

export interface OrderLimitConfig {
  is_enabled: boolean;
  time_window_hours: number;
  max_orders: number;
}

export const useOrderLimitConfig = () =>
  useSiteSetting<OrderLimitConfig>(
    'order_limit_config',
    {
      is_enabled: true,
      time_window_hours: 24,
      max_orders: 1,
    },
    (raw) => raw as OrderLimitConfig,
  );

// Re-exports so existing imports of `useInvalidateSiteSettings` / the query
// key from this module keep working after the refactor.
export { useInvalidateSiteSettings, SITE_SETTINGS_QUERY_KEY };
