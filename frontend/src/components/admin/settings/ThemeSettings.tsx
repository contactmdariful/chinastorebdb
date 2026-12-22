import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, RotateCcw, Palette, Type, Eye } from 'lucide-react';
import { useThemeSettings, ThemeConfig, applyTheme, fontOptions } from '@/hooks/useThemeSettings';
import { Json } from '@/integrations/supabase/types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ThemePreviewModal from './ThemePreviewModal';

const defaultTheme: ThemeConfig = {
  primary: '340 75% 55%',
  secondary: '45 100% 95%',
  accent: '170 60% 45%',
  background: '0 0% 100%',
  foreground: '220 15% 15%',
  muted: '220 10% 96%',
  card: '0 0% 100%',
  border: '220 15% 90%',
  darkMode: false,
  fontFamily: 'Noto Sans Bengali',
  headingFont: 'Noto Sans Bengali',
};

interface ThemePreset {
  name: string;
  nameBn: string;
  description: string;
  theme: ThemeConfig;
}

const themePresets: ThemePreset[] = [
  {
    name: 'Modern Pink',
    nameBn: 'মডার্ন পিঙ্ক',
    description: 'Clean and vibrant pink theme',
    theme: {
      primary: '340 75% 55%',
      secondary: '45 100% 95%',
      accent: '170 60% 45%',
      background: '0 0% 100%',
      foreground: '220 15% 15%',
      muted: '220 10% 96%',
      card: '0 0% 100%',
      border: '220 15% 90%',
      darkMode: false,
      fontFamily: 'Noto Sans Bengali',
      headingFont: 'Noto Sans Bengali',
    },
  },
  {
    name: 'Ocean Blue',
    nameBn: 'অশান ব্লু',
    description: 'Calm and professional blue',
    theme: {
      primary: '210 90% 50%',
      secondary: '200 50% 95%',
      accent: '38 92% 50%',
      background: '0 0% 100%',
      foreground: '222 47% 11%',
      muted: '210 40% 96%',
      card: '0 0% 100%',
      border: '214 32% 91%',
      darkMode: false,
      fontFamily: 'Inter',
      headingFont: 'Inter',
    },
  },
  {
    name: 'Forest Green',
    nameBn: 'ফরেস্ট গ্রিন',
    description: 'Natural and earthy green',
    theme: {
      primary: '142 70% 35%',
      secondary: '120 30% 95%',
      accent: '25 95% 53%',
      background: '0 0% 100%',
      foreground: '150 30% 10%',
      muted: '120 20% 96%',
      card: '0 0% 100%',
      border: '120 15% 90%',
      darkMode: false,
      fontFamily: 'Open Sans',
      headingFont: 'Merriweather',
    },
  },
  {
    name: 'Royal Purple',
    nameBn: 'রয়্যাল পার্পল',
    description: 'Elegant purple luxury',
    theme: {
      primary: '270 70% 50%',
      secondary: '280 40% 95%',
      accent: '45 93% 47%',
      background: '0 0% 100%',
      foreground: '270 30% 15%',
      muted: '270 20% 96%',
      card: '0 0% 100%',
      border: '270 15% 90%',
      darkMode: false,
      fontFamily: 'Lato',
      headingFont: 'Playfair Display',
    },
  },
  {
    name: 'Sunset Orange',
    nameBn: 'সানসেট অরেঞ্জ',
    description: 'Warm and energetic orange',
    theme: {
      primary: '25 95% 53%',
      secondary: '35 100% 96%',
      accent: '200 80% 50%',
      background: '0 0% 100%',
      foreground: '20 30% 15%',
      muted: '30 30% 96%',
      card: '0 0% 100%',
      border: '30 20% 90%',
      darkMode: false,
      fontFamily: 'Roboto',
      headingFont: 'Roboto',
    },
  },
  {
    name: 'Playful Rainbow',
    nameBn: 'প্লেফুল রেইনবো',
    description: 'Fun and colorful for kids',
    theme: {
      primary: '320 80% 55%',
      secondary: '180 80% 90%',
      accent: '45 100% 50%',
      background: '0 0% 100%',
      foreground: '260 30% 20%',
      muted: '200 50% 95%',
      card: '0 0% 100%',
      border: '200 30% 88%',
      darkMode: false,
      fontFamily: 'Nunito',
      headingFont: 'Nunito',
    },
  },
  {
    name: 'Dark Elegance',
    nameBn: 'ডার্ক এলিগেন্স',
    description: 'Sophisticated dark mode',
    theme: {
      primary: '340 75% 60%',
      secondary: '220 15% 18%',
      accent: '170 60% 50%',
      background: '220 15% 10%',
      foreground: '220 10% 95%',
      muted: '220 15% 18%',
      card: '220 15% 12%',
      border: '220 15% 20%',
      darkMode: true,
      fontFamily: 'Poppins',
      headingFont: 'Poppins',
    },
  },
  {
    name: 'Midnight Blue',
    nameBn: 'মিডনাইট ব্লু',
    description: 'Deep blue dark theme',
    theme: {
      primary: '210 100% 60%',
      secondary: '220 20% 18%',
      accent: '45 100% 55%',
      background: '222 47% 8%',
      foreground: '210 40% 95%',
      muted: '217 33% 17%',
      card: '222 47% 11%',
      border: '217 33% 20%',
      darkMode: true,
      fontFamily: 'Inter',
      headingFont: 'Lora',
    },
  },
];

// Helper to convert HSL string to hex for color picker
const hslToHex = (hsl: string): string => {
  const [h, s, l] = hsl.split(' ').map(v => parseFloat(v));
  const sNorm = s / 100;
  const lNorm = l / 100;

  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = lNorm - c / 2;

  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }

  const toHex = (val: number) => Math.round((val + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

// Helper to convert hex to HSL string
const hexToHsl = (hex: string): string => {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }

  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
};

const ThemeSettings = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: themeConfig, isLoading } = useThemeSettings();

  const [theme, setTheme] = useState<ThemeConfig>(defaultTheme);
  const [previewActive, setPreviewActive] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<ThemePreset | null>(null);

  useEffect(() => {
    if (themeConfig) {
      setTheme(themeConfig);
    }
  }, [themeConfig]);

  const updateThemeMutation = useMutation({
    mutationFn: async (newTheme: ThemeConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'theme_config')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: newTheme as unknown as Json })
          .eq('key', 'theme_config');
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert({ key: 'theme_config', value: newTheme as unknown as Json });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['site-settings-all'] });
      toast({ title: 'Theme settings saved successfully' });
      setPreviewActive(false);
    },
    onError: (error) => {
      toast({ title: 'Error saving theme', description: error.message, variant: 'destructive' });
    },
  });

  const handleColorChange = (key: keyof ThemeConfig, hex: string) => {
    const hsl = hexToHsl(hex);
    const newTheme = { ...theme, [key]: hsl };
    setTheme(newTheme);
    
    if (previewActive) {
      applyTheme(newTheme);
    }
  };

  const handleDarkModeChange = (enabled: boolean) => {
    const newTheme = { ...theme, darkMode: enabled };
    setTheme(newTheme);
    
    if (previewActive) {
      applyTheme(newTheme);
    }
  };

  const handleFontChange = (key: 'fontFamily' | 'headingFont', value: string) => {
    const newTheme = { ...theme, [key]: value };
    setTheme(newTheme);
    
    if (previewActive) {
      applyTheme(newTheme);
    }
  };

  const handlePreview = () => {
    setPreviewActive(true);
    applyTheme(theme);
    toast({ title: 'Theme preview active', description: 'Colors applied temporarily' });
  };

  const handleReset = () => {
    setTheme(defaultTheme);
    applyTheme(defaultTheme);
    setPreviewActive(false);
    toast({ title: 'Theme reset to default' });
  };

  const handleSave = () => {
    updateThemeMutation.mutate(theme);
  };

  const colorFields = [
    { key: 'primary' as const, label: 'Primary Color', description: 'Main brand color for buttons and links' },
    { key: 'secondary' as const, label: 'Secondary Color', description: 'Secondary elements and backgrounds' },
    { key: 'accent' as const, label: 'Accent Color', description: 'Accent highlights and badges' },
    { key: 'background' as const, label: 'Background', description: 'Page background color' },
    { key: 'foreground' as const, label: 'Text Color', description: 'Main text color' },
    { key: 'muted' as const, label: 'Muted Background', description: 'Subtle backgrounds and borders' },
    { key: 'card' as const, label: 'Card Background', description: 'Card and panel backgrounds' },
    { key: 'border' as const, label: 'Border Color', description: 'Default border color' },
  ];

  const handleApplyPreset = (preset: ThemePreset) => {
    setTheme(preset.theme);
    applyTheme(preset.theme);
    setPreviewActive(true);
    setPreviewModalOpen(false);
    setSelectedPreset(null);
    toast({ title: `${preset.name} theme applied`, description: 'Click Save to make permanent' });
  };

  const handleOpenPreview = (preset: ThemePreset) => {
    setSelectedPreset(preset);
    setPreviewModalOpen(true);
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Theme Colors
        </CardTitle>
        <CardDescription>
          Customize your store's color scheme. Changes will apply to both customer and admin areas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Theme Presets */}
        <div className="space-y-3">
          <Label className="text-base">Quick Presets</Label>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {themePresets.map((preset) => (
              <div
                key={preset.name}
                className="group relative rounded-lg border p-3 text-left hover:border-primary transition-colors"
              >
                <div className="flex items-center gap-2 mb-2">
                  <div 
                    className="w-4 h-4 rounded-full border"
                    style={{ backgroundColor: `hsl(${preset.theme.primary})` }}
                  />
                  <div 
                    className="w-4 h-4 rounded-full border"
                    style={{ backgroundColor: `hsl(${preset.theme.accent})` }}
                  />
                  <div 
                    className="w-4 h-4 rounded-full border"
                    style={{ backgroundColor: `hsl(${preset.theme.background})` }}
                  />
                </div>
                <p className="font-medium text-sm">{preset.nameBn}</p>
                <p className="text-xs text-muted-foreground mb-2">{preset.description}</p>
                {preset.theme.darkMode && (
                  <span className="absolute top-2 right-2 text-xs bg-muted px-1.5 py-0.5 rounded">Dark</span>
                )}
                <div className="flex gap-1.5 mt-2">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="flex-1 h-7 text-xs"
                    onClick={() => handleOpenPreview(preset)}
                  >
                    <Eye className="h-3 w-3 mr-1" />
                    Preview
                  </Button>
                  <Button 
                    size="sm" 
                    className="flex-1 h-7 text-xs"
                    onClick={() => handleApplyPreset(preset)}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Dark Mode Toggle */}
        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label className="text-base">Dark Mode</Label>
            <p className="text-sm text-muted-foreground">
              Enable dark theme for the entire site
            </p>
          </div>
          <Switch
            checked={theme.darkMode}
            onCheckedChange={handleDarkModeChange}
          />
        </div>

        {/* Font Selection */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Type className="h-5 w-5" />
            <Label className="text-base">Typography</Label>
          </div>
          
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Body Font */}
            <div className="space-y-2">
              <Label>Body Font</Label>
              <Select value={theme.fontFamily} onValueChange={(v) => handleFontChange('fontFamily', v)}>
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Select font" />
                </SelectTrigger>
                <SelectContent className="bg-background">
                  {['Bangla', 'Sans Serif', 'Serif'].map((category) => (
                    <div key={category}>
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{category}</div>
                      {fontOptions.filter(f => f.category === category).map((font) => (
                        <SelectItem key={font.value} value={font.value}>
                          <span style={{ fontFamily: `'${font.value}', sans-serif` }}>{font.name}</span>
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Main text throughout the site</p>
            </div>

            {/* Heading Font */}
            <div className="space-y-2">
              <Label>Heading Font</Label>
              <Select value={theme.headingFont} onValueChange={(v) => handleFontChange('headingFont', v)}>
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Select font" />
                </SelectTrigger>
                <SelectContent className="bg-background">
                  {['Bangla', 'Sans Serif', 'Serif'].map((category) => (
                    <div key={category}>
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{category}</div>
                      {fontOptions.filter(f => f.category === category).map((font) => (
                        <SelectItem key={font.value} value={font.value}>
                          <span style={{ fontFamily: `'${font.value}', sans-serif` }}>{font.name}</span>
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Titles and headings</p>
            </div>
          </div>

          {/* Font Preview */}
          <div className="rounded-md border p-4 space-y-2">
            <p 
              className="text-xl font-semibold"
              style={{ fontFamily: `'${theme.headingFont}', sans-serif` }}
            >
              হেডিং প্রিভিউ - Heading Preview
            </p>
            <p 
              className="text-sm"
              style={{ fontFamily: `'${theme.fontFamily}', sans-serif` }}
            >
              এটি বডি টেক্সট প্রিভিউ। This is body text preview. The quick brown fox jumps over the lazy dog.
            </p>
          </div>
        </div>

        {/* Color Pickers */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {colorFields.map((field) => (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={field.key}>{field.label}</Label>
              <div className="flex items-center gap-3">
                <Input
                  id={field.key}
                  type="color"
                  value={hslToHex(theme[field.key] as string)}
                  onChange={(e) => handleColorChange(field.key, e.target.value)}
                  className="w-16 h-10 p-1 cursor-pointer"
                />
                <div className="flex-1">
                  <p className="text-sm font-mono text-muted-foreground">
                    {theme[field.key] as string}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {field.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Preview Box */}
        <div className="rounded-lg border p-4 space-y-3">
          <Label className="text-base">Preview</Label>
          <div 
            className="rounded-lg p-4 space-y-3"
            style={{ 
              backgroundColor: `hsl(${theme.background})`,
              color: `hsl(${theme.foreground})`,
            }}
          >
            <div 
              className="rounded-md p-3"
              style={{ backgroundColor: `hsl(${theme.card})`, borderColor: `hsl(${theme.border})`, borderWidth: '1px' }}
            >
              <p className="font-medium">Card Preview</p>
              <p className="text-sm" style={{ color: `hsl(${theme.muted.replace('%', '')} / 0.6)` }}>
                This is muted text
              </p>
            </div>
            <div className="flex gap-2">
              <button
                className="px-4 py-2 rounded-md text-sm font-medium"
                style={{ backgroundColor: `hsl(${theme.primary})`, color: 'white' }}
              >
                Primary Button
              </button>
              <button
                className="px-4 py-2 rounded-md text-sm font-medium"
                style={{ backgroundColor: `hsl(${theme.secondary})`, color: `hsl(${theme.foreground})` }}
              >
                Secondary
              </button>
              <button
                className="px-4 py-2 rounded-md text-sm font-medium"
                style={{ backgroundColor: `hsl(${theme.accent})`, color: 'white' }}
              >
                Accent
              </button>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3">
          <Button onClick={handleSave} disabled={updateThemeMutation.isPending}>
            {updateThemeMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Theme
          </Button>
          <Button variant="outline" onClick={handlePreview}>
            <Palette className="mr-2 h-4 w-4" />
            Preview
          </Button>
          <Button variant="outline" onClick={handleReset}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Reset to Default
          </Button>
        </div>

        {previewActive && (
          <div className="rounded-lg bg-primary/10 border border-primary/30 p-3 text-sm">
            <p className="font-medium text-primary">Preview Mode Active</p>
            <p className="text-muted-foreground">
              Colors are temporarily applied. Save to make permanent or refresh to revert.
            </p>
          </div>
        )}
      </CardContent>

      {/* Theme Preview Modal */}
      <ThemePreviewModal
        open={previewModalOpen}
        onOpenChange={setPreviewModalOpen}
        preset={selectedPreset}
        onApply={() => selectedPreset && handleApplyPreset(selectedPreset)}
      />
    </Card>
  );
};

export default ThemeSettings;
