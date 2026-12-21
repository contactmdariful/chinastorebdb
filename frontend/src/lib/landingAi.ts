import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface AiStatus { enabled: boolean; configured: boolean; model: string; monthly_budget_usd: number; daily_limit: number; month_spent_usd: number; runs_today: number; runs_month: number }
export interface AiSettings {
  enabled: boolean; model: string; monthly_budget_usd: number; daily_limit: number; in_per_mtok: number; out_per_mtok: number;
  has_key: boolean; key_hint: string | null; month_spent_usd: number; runs_today: number; runs_month: number;
}
export interface CopyA { headline: string; subheadline: string; badge: string; benefits: { icon: string; title: string; text: string }[]; features: { title: string; text: string }[]; cta: string; offer_line: string; urgency_line: string; trust: string[] }
export interface CopyB { steps: { title: string; text: string }[]; faq: { q: string; a: string }[]; closing_title: string; closing_text: string; seo_title: string; seo_description: string }
export type AiOp =
  | { op: 'style'; id: string; device: 'desktop' | 'tablet' | 'mobile'; patch: Record<string, string | number | boolean> }
  | { op: 'props'; id: string; patch: Record<string, string | number | boolean> }
  | { op: 'move_section'; id: string; to: number }
  | { op: 'remove'; id: string }
  | { op: 'duplicate'; id: string };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('landing-ai', { body });
  if (error) {
    let msg = error.message;
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; } catch { /* keep message */ }
    throw new Error(msg);
  }
  return data as T;
}

export const aiApi = {
  status: () => call<{ status: AiStatus }>({ action: 'status' }).then((r) => r.status),
  settings: () => call<{ settings: AiSettings }>({ action: 'settings_get' }).then((r) => r.settings),
  saveSettings: (s: Partial<AiSettings> & { api_key?: string; clear_key?: boolean }) => call<{ settings: AiSettings }>({ action: 'settings_save', settings: s }).then((r) => r.settings),
  test: () => call<{ ok: boolean; reply: string }>({ action: 'test' }),
  copyA: (a: { product_id?: string | null; brief: string; tone: string }) => call<{ copy: CopyA }>({ action: 'copy', part: 'a', ...a }).then((r) => r.copy),
  copyB: (a: { product_id?: string | null; brief: string; tone: string }) => call<{ copy: CopyB }>({ action: 'copy', part: 'b', ...a }).then((r) => r.copy),
  rewrite: (a: { text: string; instruction: string; product_id?: string | null }) => call<{ text: string }>({ action: 'rewrite', ...a }).then((r) => r.text),
  assist: (a: { instruction: string; outline: unknown; selected?: string | null }) => call<{ summary: string; ops: AiOp[] }>({ action: 'assist', ...a }),
};

/** Whether the AI builder is on. Buttons for it only show when it is. */
export function useAiStatus() {
  return useQuery({ queryKey: ['landing-ai-status'], queryFn: aiApi.status, staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
}
