/** Everything the admin screens need to know about each courier company's API. */
import { BACKEND_URL } from '@/integrations/supabase/backend';
import { supabase } from '@/integrations/supabase/client';

export interface CourierSettingField {
  key: string;
  label: string;
  secret?: boolean;
}

export interface LocationLevel {
  key: string;
  label: string;
  required: boolean;
}

export interface CourierProvider {
  code: string;
  name: string;
  color: string;
  description: string;
  keyLabel: string;
  secretLabel: string | null;
  fields: CourierSettingField[];
  /** pickup stores can be loaded from the courier and one saved as default */
  hasStore: boolean;
  /** delivery place pickers on the booking screen, parents first */
  locations: LocationLevel[];
  webhook: boolean;
  guide: string;
}

export const COURIER_PROVIDERS: CourierProvider[] = [
  {
    code: 'steadfast', name: 'Steadfast', color: 'bg-blue-600', description: 'সারা বাংলাদেশ',
    keyLabel: 'API Key', secretLabel: 'Secret Key', fields: [], hasStore: false, locations: [], webhook: true,
    guide: 'Steadfast Portal → API → Webhook-এ Callback URL ও Auth Token বসিয়ে সেভ করুন।',
  },
  {
    code: 'pathao', name: 'Pathao', color: 'bg-red-500', description: 'Pathao Courier Merchant API',
    keyLabel: 'Client ID', secretLabel: 'Client Secret',
    fields: [
      { key: 'username', label: 'Merchant Email (Pathao লগইন)' },
      { key: 'password', label: 'Merchant Password', secret: true },
    ],
    hasStore: true,
    locations: [
      { key: 'city_id', label: 'City', required: false },
      { key: 'zone_id', label: 'Zone', required: false },
      { key: 'area_id', label: 'Area', required: false },
    ],
    webhook: true,
    guide: 'merchant.pathao.com → Developers API থেকে Client ID/Secret নিন। Webhook পেজে Callback URL বসান; Secret ঘরে Pathao যা দেখাবে বা আপনি যা দেবেন সেটাই চলবে।',
  },
  {
    code: 'redx', name: 'RedX', color: 'bg-orange-500', description: 'RedX OpenAPI',
    keyLabel: 'API Access Token', secretLabel: null, fields: [], hasStore: true,
    locations: [{ key: 'area_id', label: 'Delivery Area', required: true }],
    webhook: true,
    guide: 'RedX Developer API পেজ থেকে Access Token নিন এবং Webhook URL ঘরে পুরো Callback URL বসান।',
  },
  {
    code: 'carrybee', name: 'Carrybee', color: 'bg-yellow-600', description: 'Carrybee Developers API',
    keyLabel: 'Client ID', secretLabel: 'Client Secret',
    fields: [{ key: 'client_context', label: 'Client Context', secret: true }],
    hasStore: true,
    locations: [
      { key: 'city_id', label: 'City', required: false },
      { key: 'zone_id', label: 'Zone', required: false },
      { key: 'area_id', label: 'Area', required: false },
    ],
    webhook: true,
    guide: 'Carrybee Merchant Panel → Developers থেকে তিনটি credential নিন এবং Webhook-এ Callback URL বসান।',
  },
  {
    code: 'paperfly', name: 'Paperfly', color: 'bg-emerald-600', description: 'Paperfly Merchant API',
    keyLabel: 'API Username', secretLabel: 'API Password',
    fields: [
      { key: 'paperfly_key', label: 'Paperfly Key', secret: true },
      { key: 'store_name', label: 'Store Name (Paperfly-তে যে নাম আছে)' },
    ],
    hasStore: false, locations: [], webhook: true,
    guide: 'Username, Password, Paperfly Key Paperfly থেকে নিন; Callback URL তাদের দিয়ে webhook চালু করান।',
  },
  {
    code: 'ecourier', name: 'eCourier', color: 'bg-purple-600', description: 'eCourier API',
    keyLabel: 'API Key', secretLabel: 'API Secret',
    fields: [{ key: 'user_id', label: 'User ID' }],
    hasStore: false,
    locations: [
      { key: 'city', label: 'City', required: true },
      { key: 'thana', label: 'Thana', required: true },
      { key: 'postcode', label: 'Post Code', required: true },
      { key: 'area', label: 'Area', required: true },
      { key: 'package_code', label: 'Package', required: true },
    ],
    webhook: false,
    guide: 'eCourier থেকে API Key, API Secret, User ID নিন। এদের webhook নেই; স্ট্যাটাস প্রতি ৩০ মিনিটে নিজে থেকে আপডেট হয়।',
  },
];

export const courierProvider = (code?: string | null) =>
  COURIER_PROVIDERS.find((p) => p.code === (code ?? '').toLowerCase());

/** The address the courier posts status updates to. Steadfast authenticates with the Auth Token instead. */
export const courierWebhookUrl = (code: string, token?: string | null) => {
  const base = `${BACKEND_URL}/functions/v1/courier-webhook/${code.toLowerCase()}`;
  return code.toLowerCase() === 'steadfast' || !token ? base : `${base}/${token}`;
};

export const newWebhookToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('');

export interface CourierOption {
  id: string;
  name: string;
}

async function callCourier(path: string, init: RequestInit = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Login expired — please sign in again');
  const res = await fetch(`${BACKEND_URL}/functions/v1/courier/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => ({ error: `Courier error (${res.status})` }));
  if (!res.ok || data.success === false) throw new Error(data.error || `Courier error (${res.status})`);
  return data;
}

export const testCourierConnection = async (body: {
  courier_code: string;
  api_key: string;
  api_secret: string;
  settings: Record<string, string>;
}): Promise<CourierOption[]> =>
  (await callCourier('test', { method: 'POST', body: JSON.stringify(body) })).stores ?? [];

export const fetchCourierLocations = async (
  courier: string,
  level: string,
  chosen: Record<string, string>,
): Promise<CourierOption[]> =>
  (await callCourier(`get-areas?${new URLSearchParams({ ...chosen, courier, level })}`)).areas ?? [];
