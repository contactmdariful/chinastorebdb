import { createStableContext } from '@/lib/stableContext';
import React, { useContext, useEffect, ReactNode } from 'react';
import { useThemeSettings, applyTheme, ThemeConfig } from '@/hooks/useThemeSettings';

interface ThemeContextType {
  theme: ThemeConfig | undefined;
  isLoading: boolean;
}

const ThemeContext = createStableContext<ThemeContextType | undefined>('ThemeContext', undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const { data: theme, isLoading } = useThemeSettings();

  useEffect(() => {
    if (theme) {
      applyTheme(theme);
    }
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, isLoading }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
