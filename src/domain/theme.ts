export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'workdesk_theme_v1';

export const THEME_COLORS: Record<ThemeMode, string> = {
  light: '#F5F5F7',
  dark: '#141416',
};

export function normalizeThemeMode(raw: string | null | undefined): ThemeMode {
  return raw === 'dark' ? 'dark' : 'light';
}

export function getStoredTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return 'light';
  try {
    return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function toggleThemeMode(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_COLORS[mode]);
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignorar si localStorage no está disponible (p. ej. modo privado estricto)
    }
  }
}
