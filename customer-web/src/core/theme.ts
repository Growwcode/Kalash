import { useCallback, useEffect, useState } from 'react';
import type { HotelWebsiteConfigDto } from './contracts';

export type CustomerTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'kalas:customer:theme:v2';

const WEBSITE_PRESETS: Record<
  'forest' | 'classic' | 'bistro' | 'dark',
  { primaryBg: string; surfaceBg: string; accent: string; text: string; isDark: boolean }
> = {
  forest: { primaryBg: '#19271B', surfaceBg: '#F4F0E6', accent: '#526728', text: '#1E241C', isDark: false },
  classic: { primaryBg: '#241916', surfaceBg: '#FAF6EF', accent: '#A63429', text: '#171411', isDark: false },
  bistro: { primaryBg: '#282118', surfaceBg: '#F3ECE0', accent: '#9A4D1C', text: '#241B14', isDark: false },
  dark: { primaryBg: '#110E0B', surfaceBg: '#191511', accent: '#CFA15A', text: '#F4EDE2', isDark: true },
};

function readInitialTheme(): CustomerTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function applyThemeToDom(theme: CustomerTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
}

/**
 * Applies the Admin-configured website template preset and custom colors across
 * every customer page (Home, Menu, My Plate, Checkout, Tables, and Tracking).
 */
export function applyWebsiteTheme(website?: HotelWebsiteConfigDto | null) {
  if (typeof document === 'undefined' || !website) return;

  const styleKey =
    website.templateStyle === 'classic' || website.templateStyle === 'bistro' || website.templateStyle === 'dark'
      ? website.templateStyle
      : 'forest';
  const preset = WEBSITE_PRESETS[styleKey];
  const primaryBg = (website.primaryBgColor || '').trim() || preset.primaryBg;
  const surfaceBg = (website.surfaceBgColor || '').trim() || preset.surfaceBg;
  const accent = (website.accentColor || '').trim() || preset.accent;
  const text = (website.textColor || '').trim() || preset.text;
  const isDark = preset.isDark;

  const root = document.documentElement;
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const s = root.style;
  s.setProperty('--bg', surfaceBg);
  s.setProperty('--lux-bg', surfaceBg);
  s.setProperty('--surface', isDark ? '#231E18' : '#FFFFFF');
  s.setProperty('--lux-surface', isDark ? '#231E18' : '#FFFFFF');
  s.setProperty('--lux-surface-elevated', isDark ? '#2B241D' : '#FFFFFF');
  s.setProperty('--surface-muted', isDark ? '#1A1611' : `color-mix(in srgb, ${surfaceBg} 82%, #000000 6%)`);
  s.setProperty('--lux-surface-sunk', isDark ? '#14110D' : `color-mix(in srgb, ${surfaceBg} 84%, #000000 5%)`);
  s.setProperty('--text', text);
  s.setProperty('--lux-ink', text);
  s.setProperty('--text-muted', isDark ? '#B2A898' : '#5D6557');
  s.setProperty('--lux-muted', isDark ? '#B2A898' : '#5D6557');
  s.setProperty('--primary', accent);
  s.setProperty('--primary-hover', `color-mix(in srgb, ${accent} 86%, #000000)`);
  s.setProperty('--primary-soft', `color-mix(in srgb, ${accent} 13%, transparent)`);
  s.setProperty('--accent', accent);
  s.setProperty('--lux-gold-1', accent);
  s.setProperty('--lux-gold-2', `color-mix(in srgb, ${accent} 84%, #000000)`);
  s.setProperty('--lux-gold-text', accent);
  s.setProperty('--lux-gold-ink', '#FFFFFF');
  s.setProperty('--lux-btn-gold-bg', accent);
  s.setProperty('--lux-btn-gold-border', accent);
  s.setProperty('--sidebar-bg', primaryBg);
  s.setProperty('--brand-header-bg', primaryBg);
  s.setProperty('--brand-header-fg', '#FFFFFF');
  s.setProperty('--brand-header-sub', 'rgba(247, 243, 234, 0.78)');
}

export function useCustomerTheme() {
  const [theme, setThemeState] = useState<CustomerTheme>(() => {
    const initial = readInitialTheme();
    applyThemeToDom(initial);
    return initial;
  });

  useEffect(() => {
    applyThemeToDom(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: CustomerTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme, toggleTheme };
}
