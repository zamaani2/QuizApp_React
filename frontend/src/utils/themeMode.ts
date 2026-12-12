export type ThemeMode = 'light' | 'dark' | 'system';

const THEME_MODE_STORAGE_KEY = 'quizapp_theme_mode';
const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)';

export function getStoredThemeMode(): ThemeMode {
  try {
    const storedMode = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (storedMode === 'light' || storedMode === 'dark' || storedMode === 'system') {
      return storedMode;
    }
  } catch {
    return 'system';
  }
  return 'system';
}

export function applyThemeMode(mode: ThemeMode): void {
  const isDark =
    mode === 'dark' ||
    (mode === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(SYSTEM_THEME_QUERY).matches);

  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  document.body.classList.toggle('dark', isDark);
}

export function persistThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
  } catch {
    // Theme changes still apply when storage is unavailable.
  }
}

export function listenForSystemTheme(mode: ThemeMode): () => void {
  if (
    mode !== 'system' ||
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return () => {};
  }

  const mediaQuery = window.matchMedia(SYSTEM_THEME_QUERY);
  const handleSystemChange = (event: MediaQueryListEvent) => {
    applyThemeMode(event.matches ? 'dark' : 'light');
  };
  mediaQuery.addEventListener('change', handleSystemChange);
  return () => mediaQuery.removeEventListener('change', handleSystemChange);
}

export function initializeStoredThemeMode(): () => void {
  const mode = getStoredThemeMode();
  applyThemeMode(mode);
  return listenForSystemTheme(mode);
}
