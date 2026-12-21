import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Json } from '@/integrations/supabase/types';
import { useSiteSetting, SITE_SETTINGS_QUERY_KEY } from './useSiteSettingsAll';

export interface ThemeConfig {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  foreground: string;
  muted: string;
  card: string;
  border: string;
  darkMode: boolean;
  fontFamily: string;
  headingFont: string;
}

const defaultTheme: ThemeConfig = {
  primary: '24 85% 50%',
  secondary: '230 40% 16%',
  accent: '38 92% 50%',
  background: '210 20% 98%',
  foreground: '230 40% 14%',
  muted: '214 20% 95%',
  card: '0 0% 100%',
  border: '214 18% 90%',
  darkMode: false,
  fontFamily: 'Inter',
  headingFont: 'Inter',
};

/**
 * Derives the theme config from the single shared site_settings query.
 * See docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §7 — this replaces one of the
 * 11 duplicate cold-start REST calls with a select over the shared cache.
 */
export const useThemeSettings = () =>
  useSiteSetting<ThemeConfig>(
    'theme_config',
    defaultTheme,
    (raw) => ({ ...defaultTheme, ...(raw as Partial<ThemeConfig>) }),
  );

export const useUpdateTheme = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (theme: ThemeConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'theme_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: theme as unknown as Json })
          .eq('key', 'theme_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'theme_config', value: theme as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SITE_SETTINGS_QUERY_KEY });
    },
  });
};

export const fontOptions = [
  { name: 'Noto Sans Bengali', value: 'Noto Sans Bengali', url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400..700&display=swap', category: 'Bangla' },
  { name: 'Hind Siliguri', value: 'Hind Siliguri', url: 'https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@300;400;500;600;700&display=swap', category: 'Bangla' },
  { name: 'Noto Sans Bengali', value: 'Noto Sans Bengali', url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@300;400;500;600;700&display=swap', category: 'Bangla' },
  { name: 'Tiro Bangla', value: 'Tiro Bangla', url: 'https://fonts.googleapis.com/css2?family=Tiro+Bangla:ital@0;1&display=swap', category: 'Bangla' },
  { name: 'Galada', value: 'Galada', url: 'https://fonts.googleapis.com/css2?family=Galada&display=swap', category: 'Bangla' },
  { name: 'Inter', value: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Poppins', value: 'Poppins', url: 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Open Sans', value: 'Open Sans', url: 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Roboto', value: 'Roboto', url: 'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap', category: 'Sans Serif' },
  { name: 'Lato', value: 'Lato', url: 'https://fonts.googleapis.com/css2?family=Lato:wght@300;400;700&display=swap', category: 'Sans Serif' },
  { name: 'Nunito', value: 'Nunito', url: 'https://fonts.googleapis.com/css2?family=Nunito:wght@300;400;500;600;700&display=swap', category: 'Sans Serif' },
  { name: 'Playfair Display', value: 'Playfair Display', url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap', category: 'Serif' },
  { name: 'Merriweather', value: 'Merriweather', url: 'https://fonts.googleapis.com/css2?family=Merriweather:wght@300;400;700&display=swap', category: 'Serif' },
  { name: 'Lora', value: 'Lora', url: 'https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600;700&display=swap', category: 'Serif' },
];

const SELF_HOSTED_FONTS = new Set(['Inter', 'Outfit', 'Hind Siliguri']);

const loadFont = (fontValue: string) => {
  const font = fontOptions.find(f => f.value === fontValue);
  if (!font) return;

  // Self-hosted in src/index.css (Latin Inter/Outfit, Bangla Hind Siliguri): no Google Fonts download.
  if (SELF_HOSTED_FONTS.has(fontValue)) return;

  // Already loaded by a previous applyTheme call.
  if (document.querySelector(`link[data-font="${fontValue}"]`)) return;

  // Already loaded statically from index.html (e.g. sitewide Inter preload).
  // Match by font family token in any existing stylesheet href to avoid
  // shipping a duplicate Google Fonts stylesheet with different weights —
  // duplicates trigger a second font-face swap and hurt CLS/LCP.
  const familyToken = `family=${fontValue.replace(/\s+/g, '+')}`;
  const preloaded = document.querySelector(
    `link[rel="stylesheet"][href*="${familyToken}"], link[rel="preload"][href*="${familyToken}"]`,
  );
  if (preloaded) {
    preloaded.setAttribute('data-font', fontValue);
    return;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = font.url;
  link.setAttribute('data-font', fontValue);
  document.head.appendChild(link);
};

export const applyTheme = (theme: ThemeConfig) => {
  const root = document.documentElement;
  
  root.style.setProperty('--primary', theme.primary);
  root.style.setProperty('--primary-foreground', '0 0% 100%');
  root.style.setProperty('--secondary', theme.secondary);
  root.style.setProperty('--secondary-foreground', '210 15% 95%');
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-foreground', '0 0% 100%');
  root.style.setProperty('--background', theme.background);
  root.style.setProperty('--foreground', theme.foreground);
  root.style.setProperty('--muted', theme.muted);
  root.style.setProperty('--card', theme.card);
  root.style.setProperty('--border', theme.border);
  root.style.setProperty('--ring', theme.primary);
  root.style.setProperty('--input', theme.border);
  
  // Load and apply fonts
  if (theme.fontFamily) {
    loadFont(theme.fontFamily);
    root.style.setProperty('--font-body', `'${theme.fontFamily}', 'ZB Digits', 'Hind Siliguri', system-ui, sans-serif`);
  }
  
  if (theme.headingFont) {
    loadFont(theme.headingFont);
    root.style.setProperty('--font-heading', `'${theme.headingFont}', 'ZB Digits', 'Hind Siliguri', system-ui, sans-serif`);
  }
  
  if (theme.darkMode) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try { localStorage.setItem('zb-dark', theme.darkMode ? '1' : '0'); } catch { /* storage blocked */ }
};
