import { useState, useEffect } from 'react';
import PaymentGatewaySettings from '@/components/admin/PaymentGatewaySettings';
import { testSms } from '@/lib/smsText';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
// Tabs removed - now using URL-based navigation
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, Truck, Store, MessageSquare, Package, Bell, Clock, CreditCard, Shield, Palette, Image, Send, UserCheck } from 'lucide-react';
import { ShippingRates, SiteInfo } from '@/types/database';
import { DEFAULT_SMS_NOTIFY_STATUSES } from '@/lib/orderLifecycle';

import ThemeSettings from '@/components/admin/settings/ThemeSettings';
import BrandingSettings from '@/components/admin/settings/BrandingSettings';
import CouriersSettings from '@/components/admin/settings/CouriersSettings';
import SmsLogsSettings from '@/components/admin/settings/SmsLogsSettings';
import WebhookLogsSettings from '@/components/admin/settings/WebhookLogsSettings';
import AdminNotificationSettings from '@/components/admin/settings/AdminNotificationSettings';
import BlockedEntriesSettings from '@/components/admin/settings/BlockedEntriesSettings';

import ColorsSettings from '@/components/admin/settings/ColorsSettings';
import RecoverySettings from '@/components/admin/settings/RecoverySettings';
import RiskSettings from '@/components/admin/settings/RiskSettings';
import SecuritySettings from '@/components/admin/settings/SecuritySettings';
import BackupSettings from '@/components/admin/settings/BackupSettings';
import EmailSettings from '@/components/admin/settings/EmailSettings';
import OrderTeamSettingsCard from '@/components/admin/settings/OrderTeamSettings';
import MetaTrackingSettings from '@/components/admin/settings/MetaTrackingSettings';
import AdSpendSettings from '@/components/admin/settings/AdSpendSettings';
import ClaritySettings from '@/components/admin/settings/ClaritySettings';
import Ga4Settings from '@/components/admin/settings/tracking/Ga4Settings';
import GoogleAdsSettings from '@/components/admin/settings/tracking/GoogleAdsSettings';
import GtmSettings from '@/components/admin/settings/tracking/GtmSettings';
import TiktokSettings from '@/components/admin/settings/tracking/TiktokSettings';
import UtmSettings from '@/components/admin/settings/tracking/UtmSettings';
import { TRACKING_TABS } from '@/components/admin/settings/tracking/sections';
import PurchaseInfoSettings from '@/components/admin/settings/PurchaseInfoSettings';
import WhatsAppSettings from '@/components/admin/settings/WhatsAppSettings';
import { Json } from '@/integrations/supabase/types';
import { Navigate, useSearchParams } from 'react-router-dom';

interface PaymentGatewayConfig {
  uddoktapay_api_key: string;
  uddoktapay_api_url: string;
  is_enabled: boolean;
  is_sandbox: boolean;
}

interface AdvancePaymentConfig {
  is_enabled: boolean;
  // New key used by checkout
  threshold_percentage?: number;
  // Backward compatibility for old saved values
  rating_threshold?: number;
  payment_type: 'shipping' | 'full';
}

interface SmsConfig {
  api_key: string;
  sender_id: string;
  is_enabled: boolean;
  language: 'en' | 'bn';
  notify_on: string[];
}

interface InventoryAlertConfig {
  is_enabled: boolean;
  low_stock_threshold: number;
  critical_stock_threshold: number;
  admin_phone: string;
  notify_on_critical: boolean;
  notify_on_low: boolean;
  scheduled_enabled: boolean;
  scheduled_time: string;
}

interface FraudCheckConfig {
  bdcourier_api_key: string;
  bdcourier_base_url: string;
  bdcourier_enabled: boolean;
  is_enabled: boolean;
}

interface OrderLimitConfig {
  is_enabled: boolean;
  time_window_hours: number;
  max_orders: number;
}

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Order Submitted' },
  { value: 'confirmed', label: 'Order Confirmed' },
  { value: 'shipped', label: 'Order Shipped' },
  { value: 'delivered', label: 'Order Delivered' },
  { value: 'cancelled', label: 'Order Cancelled' },
  { value: 'returned', label: 'Order Returned' },
];

const Settings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  
  // Get active section from URL or default to 'site-info'
  const activeTab = searchParams.get('tab') || 'site-info';

  // Fetch shipping rates
  const { data: shippingRates, isLoading: loadingShipping } = useQuery({
    queryKey: ['admin-shipping-rates'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'shipping_rates')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as ShippingRates | null;
    },
  });

  // Fetch site info
  const { data: siteInfo, isLoading: loadingSiteInfo } = useQuery({
    queryKey: ['admin-site-info'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'site_info')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as SiteInfo | null;
    },
  });

  // Fetch SMS config
  const { data: smsConfig, isLoading: loadingSmsConfig } = useQuery({
    queryKey: ['admin-sms-config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'sms_config')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as SmsConfig | null;
    },
  });

  // Fetch inventory alerts config
  const { data: inventoryAlerts, isLoading: loadingInventoryAlerts } = useQuery({
    queryKey: ['admin-inventory-alerts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'inventory_alerts')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as InventoryAlertConfig | null;
    },
  });

  // Fetch payment gateway config
  const { data: paymentConfig, isLoading: loadingPaymentConfig } = useQuery({
    queryKey: ['admin-payment-config'],
    queryFn: async () => {
      const [{ data, error }, { data: secretRow }] = await Promise.all([
        supabase
          .from('site_settings')
          .select('value')
          .eq('key', 'payment_gateway')
          .maybeSingle(),
        supabase
          .from('site_settings')
          .select('value')
          .eq('key', 'payment_gateway_secrets')
          .maybeSingle(),
      ]);

      if (error) throw error;
      if (!data?.value) return null;
      const secrets = (secretRow?.value ?? {}) as {
        uddoktapay_api_key?: string;
        uddoktapay_api_url?: string;
      };
      return {
        ...(data.value as unknown as PaymentGatewayConfig),
        uddoktapay_api_key: secrets.uddoktapay_api_key || '',
      } as PaymentGatewayConfig;
    },
  });

  // Fetch advance payment config
  const { data: advancePaymentConfig, isLoading: loadingAdvancePayment } = useQuery({
    queryKey: ['admin-advance-payment'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'advance_payment_config')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as AdvancePaymentConfig | null;
    },
  });

  // Fetch fraud check config
  const { data: fraudCheckConfig, isLoading: loadingFraudCheck } = useQuery({
    queryKey: ['admin-fraud-check'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'fraud_check_config')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as FraudCheckConfig | null;
    },
  });

  // Fetch order limit config
  const { data: orderLimitConfig, isLoading: loadingOrderLimit } = useQuery({
    queryKey: ['admin-order-limit'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'order_limit_config')
        .maybeSingle();

      if (error) throw error;
      return (data?.value ?? null) as unknown as OrderLimitConfig | null;
    },
  });

  // Fetch single-quantity-mode config
  const { data: singleQtyConfig, isLoading: loadingSingleQty } = useQuery({
    queryKey: ['admin-single-quantity-mode'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*')
        .eq('key', 'single_quantity_mode')
        .maybeSingle();
      if (error) throw error;
      return (data?.value ?? null) as unknown as { enabled: boolean } | null;
    },
  });

  // Shipping rates form state
  const [insideDhaka, setInsideDhaka] = useState<string>('');
  const [outsideDhaka, setOutsideDhaka] = useState<string>('');
  const [freeDeliveryEnabled, setFreeDeliveryEnabled] = useState(true);

  // Site info form state
  const [nameEn, setNameEn] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');

  // SMS config form state
  const [smsApiKey, setSmsApiKey] = useState<string>('');
  const [smsSenderId, setSmsSenderId] = useState<string>('');
  const [smsEnabled, setSmsEnabled] = useState<boolean>(false);
  const [testPhone, setTestPhone] = useState<string>('');
  const [isSendingTestSms, setIsSendingTestSms] = useState<boolean>(false);
  const [smsLanguage, setSmsLanguage] = useState<'en' | 'bn'>('en');
  const [smsNotifyOn, setSmsNotifyOn] = useState<string[]>([...DEFAULT_SMS_NOTIFY_STATUSES]);

  // Inventory alerts form state
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(false);
  const [lowStockThreshold, setLowStockThreshold] = useState<string>('5');
  const [criticalStockThreshold, setCriticalStockThreshold] = useState<string>('2');
  const [adminPhone, setAdminPhone] = useState<string>('');
  const [notifyOnCritical, setNotifyOnCritical] = useState<boolean>(true);
  const [notifyOnLow, setNotifyOnLow] = useState<boolean>(true);
  const [scheduledEnabled, setScheduledEnabled] = useState<boolean>(false);
  const [scheduledTime, setScheduledTime] = useState<string>('09:00');
  const [isSendingAlert, setIsSendingAlert] = useState<boolean>(false);
  const [isSettingUpCron, setIsSettingUpCron] = useState<boolean>(false);

  // Payment gateway form state
  const [paymentEnabled, setPaymentEnabled] = useState<boolean>(false);
  const [isSandbox, setIsSandbox] = useState<boolean>(true);
  const [uddoktaPayApiKey, setUddoktaPayApiKey] = useState<string>('');
  const [uddoktaPayApiUrl, setUddoktaPayApiUrl] = useState<string>('https://sandbox.uddoktapay.com/api');

  // Advance payment form state
  const [advancePaymentEnabled, setAdvancePaymentEnabled] = useState<boolean>(false);
  const [ratingThreshold, setRatingThreshold] = useState<string>('60');
  const [advancePaymentType, setAdvancePaymentType] = useState<'shipping' | 'full'>('shipping');

  // Fraud check form state
  const [fraudCheckEnabled, setFraudCheckEnabled] = useState<boolean>(false);
  const [bdcourierApiKey, setBdcourierApiKey] = useState<string>('');
  const [bdcourierBaseUrl, setBdcourierBaseUrl] = useState<string>('https://api.bdcourier.com');
  const [bdcourierEnabled, setBdcourierEnabled] = useState<boolean>(true);
  const [isTestingFraudCheck, setIsTestingFraudCheck] = useState<boolean>(false);
  const [testFraudPhone, setTestFraudPhone] = useState<string>('');

  // Order limit form state
  const [orderLimitEnabled, setOrderLimitEnabled] = useState<boolean>(true);
  const [timeWindowHours, setTimeWindowHours] = useState<string>('24');
  const [maxOrders, setMaxOrders] = useState<string>('1');

  // Single-quantity-mode form state
  const [singleQtyEnabled, setSingleQtyEnabled] = useState<boolean>(false);

  // Initialize SMS config when data loads
  useEffect(() => {
    if (smsConfig) {
      setSmsApiKey(smsConfig.api_key || '');
      setSmsSenderId(smsConfig.sender_id || '');
      setSmsEnabled(smsConfig.is_enabled || false);
      setSmsLanguage(smsConfig.language || 'en');
      setSmsNotifyOn(smsConfig.notify_on || [...DEFAULT_SMS_NOTIFY_STATUSES]);
    }
  }, [smsConfig]);

  // Initialize inventory alerts when data loads
  useEffect(() => {
    if (inventoryAlerts) {
      setAlertsEnabled(inventoryAlerts.is_enabled || false);
      setLowStockThreshold(inventoryAlerts.low_stock_threshold?.toString() || '5');
      setCriticalStockThreshold(inventoryAlerts.critical_stock_threshold?.toString() || '2');
      setAdminPhone(inventoryAlerts.admin_phone || '');
      setNotifyOnCritical(inventoryAlerts.notify_on_critical ?? true);
      setNotifyOnLow(inventoryAlerts.notify_on_low ?? true);
      setScheduledEnabled(inventoryAlerts.scheduled_enabled ?? false);
      setScheduledTime(inventoryAlerts.scheduled_time || '09:00');
    }
  }, [inventoryAlerts]);

  // Initialize payment config when data loads
  useEffect(() => {
    if (paymentConfig) {
      setPaymentEnabled(paymentConfig.is_enabled || false);
      setIsSandbox(paymentConfig.is_sandbox ?? true);
      setUddoktaPayApiKey(paymentConfig.uddoktapay_api_key || '');
      setUddoktaPayApiUrl(paymentConfig.uddoktapay_api_url || 'https://sandbox.uddoktapay.com/api');
    }
  }, [paymentConfig]);

  // Initialize advance payment config when data loads
  useEffect(() => {
    if (advancePaymentConfig) {
      setAdvancePaymentEnabled(advancePaymentConfig.is_enabled || false);
      const threshold =
        advancePaymentConfig.threshold_percentage ??
        advancePaymentConfig.rating_threshold ??
        60;
      setRatingThreshold(threshold.toString());
      setAdvancePaymentType(advancePaymentConfig.payment_type || 'shipping');
    }
  }, [advancePaymentConfig]);

  // Initialize fraud check config when data loads
  useEffect(() => {
    if (fraudCheckConfig) {
      setFraudCheckEnabled(fraudCheckConfig.is_enabled || false);
      setBdcourierApiKey(fraudCheckConfig.bdcourier_api_key || '');
      setBdcourierBaseUrl(fraudCheckConfig.bdcourier_base_url || 'https://api.bdcourier.com');
      setBdcourierEnabled(fraudCheckConfig.bdcourier_enabled ?? true);
    }
  }, [fraudCheckConfig]);

  // Initialize order limit config when data loads
  useEffect(() => {
    if (orderLimitConfig) {
      setOrderLimitEnabled(orderLimitConfig.is_enabled ?? true);
      setTimeWindowHours((orderLimitConfig.time_window_hours || 24).toString());
      setMaxOrders((orderLimitConfig.max_orders || 1).toString());
    }
  }, [orderLimitConfig]);

  // Initialize single-quantity-mode when data loads
  useEffect(() => {
    if (singleQtyConfig) {
      setSingleQtyEnabled(!!singleQtyConfig.enabled);
    }
  }, [singleQtyConfig]);

  // Update single-quantity-mode mutation
  const updateSingleQtyMutation = useMutation({
    mutationFn: async (config: { enabled: boolean }) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'single_quantity_mode')
        .maybeSingle();
      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'single_quantity_mode');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'single_quantity_mode', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-single-quantity-mode'] });
      toast({ title: 'Quantity mode updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating quantity mode', description: error.message, variant: 'destructive' });
    },
  });

  const handleSaveSingleQty = () => {
    updateSingleQtyMutation.mutate({ enabled: singleQtyEnabled });
  };

  // Update shipping rates mutation
  const updateShippingMutation = useMutation({
    mutationFn: async (rates: ShippingRates) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'shipping_rates')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: rates as unknown as Json })
          .eq('key', 'shipping_rates');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'shipping_rates', value: rates as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-shipping-rates'] });
      queryClient.invalidateQueries({ queryKey: ['site-settings-all'] });
      toast({ title: 'Shipping rates updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating shipping rates', description: error.message, variant: 'destructive' });
    },
  });

  // Update site info mutation
  const updateSiteInfoMutation = useMutation({
    mutationFn: async (info: SiteInfo) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'site_info')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: info as unknown as Json })
          .eq('key', 'site_info');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'site_info', value: info as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-site-info'] });
      queryClient.invalidateQueries({ queryKey: ['site-settings-all'] });
      toast({ title: 'Site information updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating site information', description: error.message, variant: 'destructive' });
    },
  });

  // Update SMS config mutation
  const updateSmsConfigMutation = useMutation({
    mutationFn: async (config: SmsConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'sms_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'sms_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'sms_config', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sms-config'] });
      toast({ title: 'SMS settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating SMS settings', description: error.message, variant: 'destructive' });
    },
  });

  // Update inventory alerts mutation
  const updateInventoryAlertsMutation = useMutation({
    mutationFn: async (config: InventoryAlertConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'inventory_alerts')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'inventory_alerts');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'inventory_alerts', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-inventory-alerts'] });
      toast({ title: 'Inventory alert settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating inventory alert settings', description: error.message, variant: 'destructive' });
    },
  });

  // Update payment gateway config mutation
  const updatePaymentConfigMutation = useMutation({
    mutationFn: async (config: PaymentGatewayConfig) => {
      // The gateway API key is a secret: keep it in a separate staff-only row
      // so the publicly readable payment_gateway row never carries it.
      const { uddoktapay_api_key, ...publicConfig } = config;

      const { error: publicErr } = await supabase
        .from('site_settings')
        .upsert(
          { key: 'payment_gateway', value: publicConfig as unknown as Json },
          { onConflict: 'key' },
        );
      if (publicErr) throw publicErr;

      const { error: secretErr } = await supabase
        .from('site_settings')
        .upsert(
          {
            key: 'payment_gateway_secrets',
            value: {
              uddoktapay_api_key: uddoktapay_api_key || '',
              uddoktapay_api_url: config.uddoktapay_api_url || '',
            } as unknown as Json,
          },
          { onConflict: 'key' },
        );
      if (secretErr) throw secretErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-payment-config'] });
      toast({ title: 'Payment gateway settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating payment settings', description: error.message, variant: 'destructive' });
    },
  });

  // Update advance payment config mutation
  const updateAdvancePaymentMutation = useMutation({
    mutationFn: async (config: AdvancePaymentConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'advance_payment_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'advance_payment_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'advance_payment_config', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-advance-payment'] });
      toast({ title: 'Advance payment settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating advance payment settings', description: error.message, variant: 'destructive' });
    },
  });

  // Update fraud check config mutation
  const updateFraudCheckMutation = useMutation({
    mutationFn: async (config: FraudCheckConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'fraud_check_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'fraud_check_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'fraud_check_config', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-fraud-check'] });
      toast({ title: 'Fraud check settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating fraud check settings', description: error.message, variant: 'destructive' });
    },
  });

  const handleSaveShipping = () => {
    const inside = Number.isFinite(parseFloat(insideDhaka)) ? parseFloat(insideDhaka) : 80;
    const outside = Number.isFinite(parseFloat(outsideDhaka)) ? parseFloat(outsideDhaka) : 130;
    updateShippingMutation.mutate({ inside_dhaka: inside, outside_dhaka: outside, free_delivery_enabled: freeDeliveryEnabled });
  };

  const handleSaveSiteInfo = () => {
    updateSiteInfoMutation.mutate({
      name_en: nameEn,
      phone,
      email,
      address,
    });
  };

  // Update order limit config mutation
  const updateOrderLimitMutation = useMutation({
    mutationFn: async (config: OrderLimitConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'order_limit_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as unknown as Json })
          .eq('key', 'order_limit_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'order_limit_config', value: config as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-order-limit'] });
      queryClient.invalidateQueries({ queryKey: ['site-settings-all'] });
      toast({ title: 'Order limit settings updated successfully' });
    },
    onError: (error) => {
      toast({ title: 'Error updating order limit settings', description: error.message, variant: 'destructive' });
    },
  });

  const handleSaveSmsConfig = () => {
    updateSmsConfigMutation.mutate({
      api_key: smsApiKey,
      sender_id: smsSenderId,
      is_enabled: smsEnabled,
      language: smsLanguage,
      notify_on: smsNotifyOn,
    });
  };

  const handleSendTestSms = async () => {
    if (!testPhone.trim()) {
      toast({ title: 'Enter a phone number', variant: 'destructive' });
      return;
    }
    if (!smsApiKey || !smsSenderId) {
      toast({ title: 'Configure API Key and Sender ID first', variant: 'destructive' });
      return;
    }

    setIsSendingTestSms(true);
    try {
      // First save the current config temporarily
      await updateSmsConfigMutation.mutateAsync({
        api_key: smsApiKey, sender_id: smsSenderId, is_enabled: smsEnabled,
        language: smsLanguage, notify_on: smsNotifyOn,
      });
      
      const testMessage = testSms(smsLanguage === 'bn' ? 'bn' : 'en').text;
      
      const { data, error } = await supabase.functions.invoke('send-sms', {
        body: {
          phone: testPhone,
          message: testMessage,
        },
      });

      if (error) throw error;

      if (data?.success) {
        toast({ title: 'Test SMS sent successfully!' });
      } else {
        toast({ 
          title: 'Test SMS failed', 
          description: data?.error || 'Unknown error',
          variant: 'destructive' 
        });
      }
    } catch (error) {
      console.error('Test SMS error:', error);
      toast({ 
        title: 'Test SMS failed', 
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive' 
      });
    } finally {
      setIsSendingTestSms(false);
    }
  };

  const handleSaveInventoryAlerts = async () => {
    const config: InventoryAlertConfig = {
      is_enabled: alertsEnabled,
      low_stock_threshold: parseInt(lowStockThreshold) || 5,
      critical_stock_threshold: parseInt(criticalStockThreshold) || 2,
      admin_phone: adminPhone,
      notify_on_critical: notifyOnCritical,
      notify_on_low: notifyOnLow,
      scheduled_enabled: scheduledEnabled,
      scheduled_time: scheduledTime,
    };
    
    updateInventoryAlertsMutation.mutate(config);
    
    // If scheduled is enabled, set up the cron job
    if (scheduledEnabled && alertsEnabled) {
      setIsSettingUpCron(true);
      try {
        // Parse the time to get hour and minute
        const [hour, minute] = scheduledTime.split(':').map(Number);
        
        // Call the edge function to set up cron
        const { error } = await supabase.functions.invoke('low-stock-notification', {
          body: { action: 'setup-cron', hour, minute },
        });
        
        if (error) {
          console.error('Error setting up cron:', error);
          toast({
            title: 'Settings saved',
            description: 'Alert settings saved. Note: Scheduled job may require manual database setup.',
          });
        } else {
          toast({
            title: 'Scheduled alerts configured',
            description: `Daily alerts will be sent at ${scheduledTime}`,
          });
        }
      } catch (error) {
        console.error('Error setting up cron:', error);
      } finally {
        setIsSettingUpCron(false);
      }
    }
  };

  const handleSavePaymentConfig = () => {
    updatePaymentConfigMutation.mutate({
      uddoktapay_api_key: uddoktaPayApiKey,
      uddoktapay_api_url: uddoktaPayApiUrl,
      is_enabled: paymentEnabled,
      is_sandbox: isSandbox,
    });
  };

  const handleSaveAdvancePayment = () => {
    updateAdvancePaymentMutation.mutate({
      is_enabled: advancePaymentEnabled,
      threshold_percentage: parseInt(ratingThreshold) || 60,
      payment_type: advancePaymentType,
    });
  };

  const handleSaveOrderLimit = () => {
    updateOrderLimitMutation.mutate({
      is_enabled: orderLimitEnabled,
      time_window_hours: parseInt(timeWindowHours) || 24,
      max_orders: parseInt(maxOrders) || 1,
    });
  };

  const handleSaveFraudCheck = async () => {
    await updateFraudCheckMutation.mutateAsync({
      is_enabled: fraudCheckEnabled,
      bdcourier_api_key: bdcourierApiKey,
      bdcourier_base_url: bdcourierBaseUrl,
      bdcourier_enabled: bdcourierEnabled,
    });
  };

  const handleTestFraudCheck = async () => {
    if (!testFraudPhone.trim()) {
      toast({ title: 'Enter a phone number to test', variant: 'destructive' });
      return;
    }
    if (!bdcourierApiKey) {
      toast({ title: 'Configure bdcourier API Key first', variant: 'destructive' });
      return;
    }

    setIsTestingFraudCheck(true);
    try {
      await handleSaveFraudCheck();

      const { data, error } = await supabase.functions.invoke('check-courier-history', {
        body: { phone: testFraudPhone, skipCache: true },
      });

      if (error) throw error;

      if (data?.success) {
        const source = data.source === 'courier' ? 'Courier API (bdcourier)' : data.source === 'internal' ? 'Internal Database' : 'New Customer';
        const courierNames = data.courierData ? Object.keys(data.courierData).join(', ') : 'N/A';
        toast({
          title: `Rating: ${data.rating}%`,
          description: `Source: ${source}. Couriers: ${courierNames}. Deliveries: ${data.totalDeliveries}, Success: ${data.successfulDeliveries}, Failed: ${data.failedDeliveries}`,
        });
      } else {
        toast({
          title: 'Fraud check completed',
          description: data?.message || 'No data found',
        });
      }
    } catch (error) {
      toast({
        title: 'Error checking fraud history',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsTestingFraudCheck(false);
    }
  };

  const handleSendTestAlert = async () => {
    setIsSendingAlert(true);
    try {
      const { data, error } = await supabase.functions.invoke('low-stock-notification', {
        body: {},
      });

      if (error) throw error;

      if (data?.success) {
        toast({
          title: 'Low stock alert sent',
          description: `Found ${data.criticalCount} critical and ${data.lowStockCount} low stock items`,
        });
      } else {
        toast({
          title: 'Alert check completed',
          description: data?.message || 'No alerts to send',
        });
      }
    } catch (error) {
      toast({
        title: 'Error sending alert',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsSendingAlert(false);
    }
  };

  const toggleNotifyStatus = (status: string) => {
    if (smsNotifyOn.includes(status)) {
      setSmsNotifyOn(smsNotifyOn.filter((s) => s !== status));
    } else {
      setSmsNotifyOn([...smsNotifyOn, status]);
    }
  };

  // Set initial values when data loads
  useEffect(() => {
    if (shippingRates) {
      setInsideDhaka(shippingRates.inside_dhaka?.toString() || '80');
      setOutsideDhaka(shippingRates.outside_dhaka?.toString() || '130');
      setFreeDeliveryEnabled(shippingRates.free_delivery_enabled !== false);
    }
  }, [shippingRates]);

  useEffect(() => {
    if (siteInfo) {
      setNameEn(siteInfo.name_en || '');
      setPhone(siteInfo.phone || '');
      setEmail(siteInfo.email || '');
      setAddress(siteInfo.address || '');
    }
  }, [siteInfo]);

  // Get page title based on active tab
  const getPageTitle = () => {
    switch (activeTab) {
      case 'shipping': return 'Shipping Settings';
      case 'site-info': return 'Site Information';
      case 'branding': return 'Branding';
      case 'theme': return 'Theme Settings';
      case 'sms': return 'SMS Notifications';
      case 'whatsapp': return 'WhatsApp';
      case 'email': return 'E-mail';
      case 'admin-notifications': return 'Admin Notifications';
      case 'inventory-alerts': return 'Inventory Alerts';
      case 'payment': return 'Payment Gateway';
      case 'advance-payment': return 'Advance Payment';
      case 'fraud-check': return 'Fraud Check Settings';
      case 'colors': return 'Colors Management';
      case 'clarity': return 'Microsoft Clarity';
      case 'ga4': case 'google-ads': case 'gtm': case 'tiktok': case 'utm': return TRACKING_TABS[activeTab].title;
      case 'purchase-info': return 'Delivery & Guarantee';
      default: return 'Settings';
    }
  };

  const getPageDescription = () => {
    switch (activeTab) {
      case 'shipping': return 'Configure shipping costs for different zones';
      case 'site-info': return 'Configure your store name and contact details';
      case 'branding': return 'Customize your store logo and favicon';
      case 'theme': return 'Customize your store appearance';
      case 'sms': return 'Configure SMS notification settings';
      case 'whatsapp': return 'Order messages, admin alerts and login codes through your own WhatsApp number';
      case 'email': return 'Your own SMTP mailbox: order mails, staff alerts, password resets, mail log';
      case 'admin-notifications': return 'Configure admin/team new order SMS alerts';
      case 'inventory-alerts': return 'Set up low stock alerts';
      case 'payment': return 'Configure payment gateway settings';
      case 'advance-payment': return 'Configure advance payment for risky orders';
      case 'fraud-check': return 'Configure Steadfast portal credentials for fraud checking';
      case 'colors': return 'Manage product colors for your store';
      case 'clarity': return 'Visitor recordings and heatmaps for the storefront';
      case 'ga4': case 'google-ads': case 'gtm': case 'tiktok': case 'utm': return TRACKING_TABS[activeTab].description;
      case 'purchase-info': return 'Delivery time, payment and return promises on product pages';
      default: return 'Manage your store settings';
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">{getPageTitle()}</h1>
          <p className="text-muted-foreground">{getPageDescription()}</p>
        </div>

        {activeTab === 'shipping' && (
            <Card>
              <CardHeader>
                <CardTitle>Shipping Rates</CardTitle>
                <CardDescription>
                  Configure shipping costs for different zones in Bangladesh
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingShipping ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
                      <div className="space-y-1">
                        <Label htmlFor="free-delivery-enabled" className="text-base">Free delivery</Label>
                        <p className="text-sm text-muted-foreground font-bangla">
                          চালু থাকলে "Free shipping" দেওয়া প্রোডাক্টে ডেলিভারি ফ্রি। বন্ধ করলে সব অর্ডারে নিচের চার্জ লাগবে, আর পেজের ব্যাজ, FAQ, চেকআউট, ইনভয়েস, SMS ও Meta-র হিসাব একসাথে বদলে যাবে।
                        </p>
                      </div>
                      <Switch id="free-delivery-enabled" checked={freeDeliveryEnabled} onCheckedChange={setFreeDeliveryEnabled} />
                    </div>
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="inside-dhaka">Inside Dhaka (৳)</Label>
                        <Input
                          id="inside-dhaka"
                          type="number"
                          min="0"
                          value={insideDhaka}
                          onChange={(e) => setInsideDhaka(e.target.value)}
                          placeholder="80"
                        />
                        <p className="text-sm text-muted-foreground">
                          Shipping cost for orders within Dhaka city
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="outside-dhaka">Outside Dhaka (৳)</Label>
                        <Input
                          id="outside-dhaka"
                          type="number"
                          min="0"
                          value={outsideDhaka}
                          onChange={(e) => setOutsideDhaka(e.target.value)}
                          placeholder="130"
                        />
                        <p className="text-sm text-muted-foreground">
                          Shipping cost for orders outside Dhaka
                        </p>
                      </div>
                    </div>
                    <Button
                      onClick={handleSaveShipping}
                      disabled={updateShippingMutation.isPending}
                    >
                      {updateShippingMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save Shipping Rates
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {activeTab === 'site-info' && (
            <Card>
              <CardHeader>
                <CardTitle>Site Information</CardTitle>
                <CardDescription>
                  Configure your store name and contact details
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingSiteInfo ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="name-en">Store Name (English)</Label>
                        <Input
                          id="name-en"
                          value={nameEn}
                          onChange={(e) => setNameEn(e.target.value)}
                          placeholder="ChinaStoreBD"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="phone">Phone Number</Label>
                        <Input
                          id="phone"
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+880 1XXX-XXXXXX"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="email">Email Address</Label>
                        <Input
                          id="email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="contact@example.com"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="address">Store Address</Label>
                      <Textarea
                        id="address"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Enter your store address"
                        rows={3}
                      />
                    </div>

                    <Button
                      onClick={handleSaveSiteInfo}
                      disabled={updateSiteInfoMutation.isPending}
                    >
                      {updateSiteInfoMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save Site Information
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {activeTab === 'branding' && <BrandingSettings />}

        {activeTab === 'theme' && <ThemeSettings />}

        {activeTab === 'sms' && (
            <Card>
              <CardHeader>
                <CardTitle>SMS Notifications</CardTitle>
                <CardDescription>
                  Configure BulkSMSBD integration to send order status notifications to customers
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingSmsConfig ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Enable/Disable Toggle */}
                    <div className="flex items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base">Enable SMS Notifications</Label>
                        <p className="text-sm text-muted-foreground">
                          Send automatic SMS to customers when order status changes
                        </p>
                      </div>
                      <Switch
                        checked={smsEnabled}
                        onCheckedChange={setSmsEnabled}
                      />
                    </div>

                    {/* API Credentials */}
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="sms-api-key">BulkSMSBD API Key</Label>
                        <Input
                          id="sms-api-key"
                          type="password"
                          value={smsApiKey}
                          onChange={(e) => setSmsApiKey(e.target.value)}
                          placeholder="Enter your API key"
                        />
                        <p className="text-sm text-muted-foreground">
                          Get your API key from{' '}
                          <a
                            href="https://bulksmsbd.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary underline"
                          >
                            bulksmsbd.com
                          </a>
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="sms-sender-id">Sender ID</Label>
                        <Input
                          id="sms-sender-id"
                          value={smsSenderId}
                          onChange={(e) => setSmsSenderId(e.target.value)}
                          placeholder="e.g., 8809617XXXXXX"
                        />
                        <p className="text-sm text-muted-foreground">
                          Your approved sender ID or masking name
                        </p>
                      </div>
                    </div>

                    {/* Message Language */}
                    <div className="space-y-2">
                      <Label>Message Language</Label>
                      <Select value={smsLanguage} onValueChange={(v) => setSmsLanguage(v as 'en' | 'bn')}>
                        <SelectTrigger className="w-[200px]">
                          <SelectValue placeholder="Select language" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="bn">বাংলা (Bengali)</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-sm text-muted-foreground">
                        Language for SMS messages sent to customers
                      </p>
                    </div>

                    {/* Notification Events */}
                    <div className="space-y-3">
                      <Label>Send Notifications For</Label>
                      <div className="space-y-2">
                        {STATUS_OPTIONS.map((option) => (
                          <div key={option.value} className="flex items-center space-x-2">
                            <Checkbox
                              id={`notify-${option.value}`}
                              checked={smsNotifyOn.includes(option.value)}
                              onCheckedChange={() => toggleNotifyStatus(option.value)}
                            />
                            <label
                              htmlFor={`notify-${option.value}`}
                              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                            >
                              {option.label}
                            </label>
                          </div>
                        ))}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Select which order status changes should trigger SMS notifications
                      </p>
                    </div>

                    {/* Test SMS Section */}
                    <div className="rounded-lg border p-4 bg-muted/30 space-y-3">
                      <Label className="text-base">Send Test SMS</Label>
                      <p className="text-sm text-muted-foreground">
                        Test your SMS configuration by sending a test message
                      </p>
                      <div className="flex gap-2">
                        <Input
                          value={testPhone}
                          onChange={(e) => setTestPhone(e.target.value)}
                          placeholder="Enter phone number (e.g., 01712345678)"
                          className="max-w-xs"
                        />
                        <Button
                          variant="outline"
                          onClick={handleSendTestSms}
                          disabled={isSendingTestSms || !smsApiKey || !smsSenderId}
                        >
                          {isSendingTestSms ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="mr-2 h-4 w-4" />
                          )}
                          Send Test
                        </Button>
                      </div>
                    </div>

                    <Button
                      onClick={handleSaveSmsConfig}
                      disabled={updateSmsConfigMutation.isPending}
                    >
                      {updateSmsConfigMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save SMS Settings
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {activeTab === 'inventory-alerts' && (
            <Card>
              <CardHeader>
                <CardTitle>Inventory Alerts</CardTitle>
                <CardDescription>
                  Configure SMS notifications for low stock items to admin phone
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingInventoryAlerts ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Enable/Disable Toggle */}
                    <div className="flex items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base">Enable Inventory Alerts</Label>
                        <p className="text-sm text-muted-foreground">
                          Send SMS alerts when stock levels are low or critical
                        </p>
                      </div>
                      <Switch
                        checked={alertsEnabled}
                        onCheckedChange={setAlertsEnabled}
                      />
                    </div>

                    {/* Admin Phone */}
                    <div className="space-y-2">
                      <Label htmlFor="admin-phone">Admin Phone Number</Label>
                      <Input
                        id="admin-phone"
                        type="tel"
                        value={adminPhone}
                        onChange={(e) => setAdminPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                      />
                      <p className="text-sm text-muted-foreground">
                        Bangladesh phone number to receive low stock alerts
                      </p>
                    </div>

                    {/* Thresholds */}
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="low-stock-threshold">Low Stock Threshold</Label>
                        <Input
                          id="low-stock-threshold"
                          type="number"
                          min="1"
                          value={lowStockThreshold}
                          onChange={(e) => setLowStockThreshold(e.target.value)}
                          placeholder="5"
                        />
                        <p className="text-sm text-muted-foreground">
                          Items with stock at or below this level are considered low
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="critical-stock-threshold">Critical Stock Threshold</Label>
                        <Input
                          id="critical-stock-threshold"
                          type="number"
                          min="0"
                          value={criticalStockThreshold}
                          onChange={(e) => setCriticalStockThreshold(e.target.value)}
                          placeholder="2"
                        />
                        <p className="text-sm text-muted-foreground">
                          Items at or below this need immediate attention
                        </p>
                      </div>
                    </div>

                    {/* Notification Types */}
                    <div className="space-y-4">
                      <Label className="text-base">Alert Types</Label>
                      <div className="space-y-3">
                        <div className="flex items-center space-x-3">
                          <Checkbox
                            id="notify-critical"
                            checked={notifyOnCritical}
                            onCheckedChange={(checked) => setNotifyOnCritical(checked === true)}
                          />
                          <Label htmlFor="notify-critical" className="font-normal cursor-pointer">
                            Send alerts for critical stock items (highest priority)
                          </Label>
                        </div>
                        <div className="flex items-center space-x-3">
                          <Checkbox
                            id="notify-low"
                            checked={notifyOnLow}
                            onCheckedChange={(checked) => setNotifyOnLow(checked === true)}
                          />
                          <Label htmlFor="notify-low" className="font-normal cursor-pointer">
                            Send alerts for low stock items
                          </Label>
                        </div>
                      </div>
                    </div>

                    {/* Scheduled Alerts */}
                    <div className="space-y-4 rounded-lg border p-4">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="text-base flex items-center gap-2">
                            <Clock className="h-4 w-4" />
                            Scheduled Daily Alerts
                          </Label>
                          <p className="text-sm text-muted-foreground">
                            Automatically send low stock alerts at a specific time each day
                          </p>
                        </div>
                        <Switch
                          checked={scheduledEnabled}
                          onCheckedChange={setScheduledEnabled}
                        />
                      </div>
                      
                      {scheduledEnabled && (
                        <div className="space-y-2 pt-2">
                          <Label htmlFor="scheduled-time">Alert Time (24-hour format)</Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id="scheduled-time"
                              type="time"
                              value={scheduledTime}
                              onChange={(e) => setScheduledTime(e.target.value)}
                              className="w-32"
                            />
                            <span className="text-sm text-muted-foreground">
                              Bangladesh Time (BST/UTC+6)
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            The system will check inventory and send alerts at this time daily
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap gap-3">
                      <Button
                        onClick={handleSaveInventoryAlerts}
                        disabled={updateInventoryAlertsMutation.isPending || isSettingUpCron}
                      >
                        {(updateInventoryAlertsMutation.isPending || isSettingUpCron) ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="mr-2 h-4 w-4" />
                        )}
                        Save Alert Settings
                      </Button>
                      <Button
                        variant="outline"
                        onClick={handleSendTestAlert}
                        disabled={isSendingAlert || !alertsEnabled || !adminPhone}
                      >
                        {isSendingAlert ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Bell className="mr-2 h-4 w-4" />
                        )}
                        Send Alert Now
                      </Button>
                    </div>

                    {/* Info Box */}
                    <div className="rounded-lg bg-muted p-4 text-sm">
                      <p className="font-medium mb-2">How it works:</p>
                      <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                        <li>Click "Send Alert Now" to check current inventory and send SMS alerts</li>
                        <li>Enable scheduled alerts to automatically check inventory daily</li>
                        <li>SMS will be sent using your configured BulkSMSBD credentials</li>
                        <li>Make sure SMS notifications are enabled in the SMS tab</li>
                        <li>You can also trigger alerts from the Inventory page</li>
                      </ul>
                      {scheduledEnabled && (
                        <div className="mt-3 pt-3 border-t border-border">
                          <p className="text-primary font-medium mb-2">
                            ✓ Scheduled: Daily alerts at {scheduledTime} (BST)
                          </p>
                          <p className="text-muted-foreground">
                            The server checks stock and sends the SMS automatically every day at this time.
                          </p>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {activeTab === 'payment' && <PaymentGatewaySettings />}

        {activeTab === 'advance-payment' && (
            <Card>
              <CardHeader>
                <CardTitle>Advance Payment Rules</CardTitle>
                <CardDescription>
                  Configure when customers must pay in advance based on their courier delivery history
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingAdvancePayment ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Enable/Disable Toggle */}
                    <div className="flex items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base">Enable Advance Payment Rule</Label>
                        <p className="text-sm text-muted-foreground">
                          Require advance payment from customers with poor delivery history
                        </p>
                      </div>
                      <Switch
                        checked={advancePaymentEnabled}
                        onCheckedChange={setAdvancePaymentEnabled}
                      />
                    </div>

                    {/* Rating Threshold */}
                    <div className="space-y-2">
                      <Label htmlFor="rating-threshold">Delivery Rating Threshold (%)</Label>
                      <Input
                        id="rating-threshold"
                        type="number"
                        min="0"
                        max="100"
                        value={ratingThreshold}
                        onChange={(e) => setRatingThreshold(e.target.value)}
                        placeholder="80"
                      />
                      <p className="text-sm text-muted-foreground">
                        Customers with delivery rating below this percentage will be required to pay in advance.
                        Default is 60%.
                      </p>
                    </div>

                    {/* Payment Type */}
                    <div className="space-y-2">
                      <Label>Advance Payment Amount</Label>
                      <Select value={advancePaymentType} onValueChange={(v) => setAdvancePaymentType(v as 'shipping' | 'full')}>
                        <SelectTrigger className="w-[280px]">
                          <SelectValue placeholder="Select payment type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="shipping">Shipping Cost Only</SelectItem>
                          <SelectItem value="full">Full Order Amount</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-sm text-muted-foreground">
                        Choose what amount the customer must pay in advance
                      </p>
                    </div>

                    {/* How it works */}
                    <div className="rounded-lg bg-muted p-4 text-sm">
                      <p className="font-medium mb-2">How it works:</p>
                      <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                        <li>When a customer places an order, their phone number is checked against courier delivery history</li>
                        <li>If their delivery success rate is below {ratingThreshold}%, they'll be asked to pay in advance</li>
                        <li>Payment is processed through UddoktaPay (must be configured)</li>
                        <li>Order is only confirmed after successful payment</li>
                        <li>This helps reduce failed deliveries and COD cancellations</li>
                      </ul>
                    </div>

                    <Button
                      onClick={handleSaveAdvancePayment}
                      disabled={updateAdvancePaymentMutation.isPending}
                    >
                      {updateAdvancePaymentMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save Advance Payment Settings
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {activeTab === 'fraud-check' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserCheck className="h-5 w-5" />
                  কুরিয়ার রেটিং চেক (bdcourier.com)
                </CardTitle>
                <CardDescription>
                  bdcourier.com API ব্যবহার করে কাস্টমারের ডেলিভারি হিস্টোরি চেক করুন। সকল কুরিয়ারের (Pathao, Steadfast, RedX ইত্যাদি) ডেটা একসাথে পাওয়া যায়।
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingFraudCheck ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Enable/Disable Toggle */}
                    <div className="flex items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base">কুরিয়ার রেটিং চেক চালু করুন</Label>
                        <p className="text-sm text-muted-foreground">
                          চেকআউটের সময় কাস্টমারের ডেলিভারি রেটিং যাচাই করুন
                        </p>
                      </div>
                      <Switch
                        checked={fraudCheckEnabled}
                        onCheckedChange={setFraudCheckEnabled}
                      />
                    </div>

                    {/* bdcourier Enable Toggle */}
                    <div className="flex items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base">bdcourier.com API ব্যবহার করুন</Label>
                        <p className="text-sm text-muted-foreground">
                          bdcourier.com থেকে সকল কুরিয়ারের ডেটা একসাথে নিন
                        </p>
                      </div>
                      <Switch
                        checked={bdcourierEnabled}
                        onCheckedChange={setBdcourierEnabled}
                      />
                    </div>

                    {/* Base URL */}
                    <div className="space-y-2">
                      <Label htmlFor="bdcourier-base-url">Base URL</Label>
                      <Input
                        id="bdcourier-base-url"
                        value={bdcourierBaseUrl}
                        onChange={(e) => setBdcourierBaseUrl(e.target.value)}
                        placeholder="https://api.bdcourier.com"
                      />
                      <p className="text-sm text-muted-foreground">
                        ডিফল্ট: https://api.bdcourier.com — সাধারণত পরিবর্তন করতে হয় না।
                      </p>
                    </div>

                    {/* API Key */}
                    <div className="space-y-2">
                      <Label htmlFor="bdcourier-api-key">API Key</Label>
                      <Input
                        id="bdcourier-api-key"
                        type="password"
                        value={bdcourierApiKey}
                        onChange={(e) => setBdcourierApiKey(e.target.value)}
                        placeholder="আপনার bdcourier API Key দিন"
                      />
                      <p className="text-sm text-muted-foreground">
                        API Key পেতে{' '}
                        <a
                          href="https://bdcourier.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline"
                        >
                          bdcourier.com
                        </a>
                        {' '}এ রেজিস্ট্রেশন করুন এবং API Key সংগ্রহ করুন।
                      </p>
                    </div>

                    {/* Info */}
                    <div className="rounded-lg bg-muted p-4 text-sm">
                      <p className="font-medium mb-2">কিভাবে কাজ করে:</p>
                      <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                        <li>চেকআউটে কাস্টমারের ফোন নম্বর দিয়ে bdcourier API কল হয়</li>
                        <li>Pathao, Steadfast, RedX সহ সকল কুরিয়ারের ডেলিভারি হিস্টোরি একসাথে পাওয়া যায়</li>
                        <li>সকল কুরিয়ারের ডেটা একত্রিত করে overall delivery rating বের করা হয়</li>
                        <li>রেটিং কম হলে Advance Payment Rules অনুযায়ী অগ্রিম পেমেন্ট চাওয়া হয়</li>
                        <li>bdcourier ব্যর্থ হলে Pathao/RedX API আলাদাভাবে চেক করা হয় (fallback)</li>
                        <li>ক্যাশ ২৪ ঘণ্টা রাখা হয়, নতুন কাস্টমারের জন্য ১৫ মিনিট</li>
                      </ul>
                    </div>

                    {/* Test Section */}
                    <div className="rounded-lg border p-4 bg-muted/30 space-y-3">
                      <Label className="text-base">টেস্ট করুন</Label>
                      <p className="text-sm text-muted-foreground">
                        একটি ফোন নম্বর দিয়ে রেটিং চেক টেস্ট করুন
                      </p>
                      <div className="flex gap-2">
                        <Input
                          type="tel"
                          value={testFraudPhone}
                          onChange={(e) => setTestFraudPhone(e.target.value)}
                          placeholder="01XXXXXXXXX"
                          className="max-w-xs"
                        />
                        <Button
                          variant="outline"
                          onClick={handleTestFraudCheck}
                          disabled={isTestingFraudCheck || !fraudCheckEnabled || !bdcourierApiKey}
                        >
                          {isTestingFraudCheck ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <UserCheck className="mr-2 h-4 w-4" />
                          )}
                          টেস্ট চেক
                        </Button>
                      </div>
                    </div>

                    <Button
                      onClick={handleSaveFraudCheck}
                      disabled={updateFraudCheckMutation.isPending}
                    >
                      {updateFraudCheckMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      সেটিংস সেভ করুন
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
        )}

        {/* Couriers Tab */}
        {activeTab === 'couriers' && <CouriersSettings />}

        {/* SMS Logs Tab */}
        {activeTab === 'sms-logs' && <SmsLogsSettings />}

        {/* Admin Notifications Tab */}
        {activeTab === 'admin-notifications' && <AdminNotificationSettings />}
        {activeTab === 'whatsapp' && <WhatsAppSettings />}

        {/* Webhook Logs Tab */}
        {activeTab === 'webhook-logs' && <WebhookLogsSettings />}

        {/* Colors Tab */}
        {activeTab === 'colors' && <ColorsSettings />}

        {/* Meta Tracking Tab */}
        {activeTab === 'meta-tracking' && <div className="space-y-6"><MetaTrackingSettings /><AdSpendSettings /></div>}
        {activeTab === 'recovery' && <RecoverySettings />}
        {activeTab === 'risk' && <RiskSettings />}
        {activeTab === 'security' && <SecuritySettings />}
        {activeTab === 'backups' && <BackupSettings />}
        {activeTab === 'email' && <EmailSettings />}
        {activeTab === 'order-team' && <OrderTeamSettingsCard />}
        {activeTab === 'clarity' && <ClaritySettings />}
        {activeTab === 'ga4' && <Ga4Settings />}
        {activeTab === 'google-ads' && <GoogleAdsSettings />}
        {activeTab === 'gtm' && <GtmSettings />}
        {activeTab === 'tiktok' && <TiktokSettings />}
        {activeTab === 'utm' && <UtmSettings />}
        {/* The old single "Tracking hub" page was split into the pages above; keep old bookmarks working. */}
        {activeTab === 'tracking-hub' && <Navigate to="/admin/settings?tab=ga4" replace />}
        {activeTab === 'purchase-info' && <PurchaseInfoSettings />}

        {/* Blocked Entries Tab */}
        {activeTab === 'blocked-entries' && <BlockedEntriesSettings />}

        {/* Order Limits Tab */}
        {activeTab === 'order-limits' && (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Order Limits
                </CardTitle>
                <CardDescription>
                  Control how many orders a customer can place within a specific time window
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {loadingOrderLimit ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    {/* Enable/Disable */}
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-base">Enable Order Limiting</Label>
                        <p className="text-sm text-muted-foreground">
                          Restrict customers from placing too many orders in a short time
                        </p>
                      </div>
                      <Switch
                        checked={orderLimitEnabled}
                        onCheckedChange={setOrderLimitEnabled}
                      />
                    </div>

                    {orderLimitEnabled && (
                      <div className="space-y-4 border-t pt-4">
                        {/* Time Window */}
                        <div className="space-y-2">
                          <Label>Time Window (Hours)</Label>
                          <Select value={timeWindowHours} onValueChange={setTimeWindowHours}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="6">6 Hours</SelectItem>
                              <SelectItem value="12">12 Hours</SelectItem>
                              <SelectItem value="24">24 Hours</SelectItem>
                              <SelectItem value="48">48 Hours</SelectItem>
                              <SelectItem value="72">72 Hours</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            The time period within which orders are counted
                          </p>
                        </div>

                        {/* Max Orders */}
                        <div className="space-y-2">
                          <Label>Maximum Orders Allowed</Label>
                          <Select value={maxOrders} onValueChange={setMaxOrders}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                <SelectItem key={n} value={n.toString()}>
                                  {n} {n === 1 ? 'Order' : 'Orders'}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            How many orders a customer can place within the time window
                          </p>
                        </div>

                        {/* Summary */}
                        <div className="rounded-lg bg-muted p-4 text-sm">
                          <p className="font-medium mb-2">Current Configuration:</p>
                          <p className="text-muted-foreground">
                            A customer can place maximum <strong>{maxOrders}</strong> order(s) within <strong>{timeWindowHours}</strong> hour(s).
                            After reaching the limit, they must wait until the time window expires.
                          </p>
                        </div>
                      </div>
                    )}

                    {!orderLimitEnabled && (
                      <div className="rounded-lg bg-muted p-4 text-sm">
                        <p className="text-muted-foreground">
                          Order limiting is disabled. Customers can place unlimited orders without any time restriction.
                        </p>
                      </div>
                    )}

                    <Button
                      onClick={handleSaveOrderLimit}
                      disabled={updateOrderLimitMutation.isPending}
                    >
                      {updateOrderLimitMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save Order Limit Settings
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Order Behavior
                </CardTitle>
                <CardDescription>
                  Control how product quantities behave during checkout
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {loadingSingleQty ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-base">Allow only 1 quantity per order</Label>
                        <p className="text-sm text-muted-foreground">
                          When enabled, customers cannot add multiple units of the same product. Best for single-item campaigns.
                        </p>
                      </div>
                      <Switch
                        checked={singleQtyEnabled}
                        onCheckedChange={setSingleQtyEnabled}
                      />
                    </div>
                    <Button
                      onClick={handleSaveSingleQty}
                      disabled={updateSingleQtyMutation.isPending}
                    >
                      {updateSingleQtyMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Save Quantity Mode
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default Settings;
