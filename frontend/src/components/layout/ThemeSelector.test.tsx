import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeSelector } from './ThemeSelector';

const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)';
type ThemeChangeListener = (event: MediaQueryListEvent) => void;

const installMatchMedia = (initialDark = false) => {
  let prefersDark = initialDark;
  const listeners = new Set<ThemeChangeListener>();

  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query === SYSTEM_THEME_QUERY && prefersDark;
    },
    onchange: null,
    addEventListener: (_eventName: string, listener: ThemeChangeListener) => {
      if (query === SYSTEM_THEME_QUERY) listeners.add(listener);
    },
    removeEventListener: (_eventName: string, listener: ThemeChangeListener) => {
      if (query === SYSTEM_THEME_QUERY) listeners.delete(listener);
    },
    addListener: (listener: ThemeChangeListener) => {
      if (query === SYSTEM_THEME_QUERY) listeners.add(listener);
    },
    removeListener: (listener: ThemeChangeListener) => {
      if (query === SYSTEM_THEME_QUERY) listeners.delete(listener);
    },
    dispatchEvent: () => true,
  }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia });

  return {
    matchMedia,
    setPreference: (isDark: boolean) => {
      prefersDark = isDark;
      const event = new Event('change') as MediaQueryListEvent;
      Object.defineProperty(event, 'matches', { value: prefersDark });
      listeners.forEach((listener) => listener(event));
    },
    get listenerCount() {
      return listeners.size;
    },
  };
};

const openThemeMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and theme preferences' }));
};

const createStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, String(value)),
  };
};

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');

beforeEach(() => {
  vi.stubGlobal('localStorage', createStorage());
  localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-app-theme');
  document.body.className = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalMatchMedia) {
    Object.defineProperty(window, 'matchMedia', originalMatchMedia);
  } else {
    Reflect.deleteProperty(window, 'matchMedia');
  }
});

describe('ThemeSelector', () => {
  it('initializes the stored accent and mode independently', async () => {
    localStorage.setItem('preferredTheme', 'purple');
    localStorage.setItem('quizapp_theme_mode', 'dark');
    installMatchMedia(false);

    render(<ThemeSelector />);

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-app-theme', 'purple');
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    });
    openThemeMenu();

    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: /Purple Vibrant/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches accents and modes without changing the other preference', async () => {
    installMatchMedia(false);
    render(<ThemeSelector />);
    openThemeMenu();

    fireEvent.click(screen.getByRole('button', { name: /Green Vibrant/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-app-theme', 'green');
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    });
    expect(localStorage.getItem('preferredTheme')).toBe('green');
    expect(localStorage.getItem('quizapp_theme_mode')).toBe('dark');

    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-app-theme', 'green');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    for (const [theme, label] of [
      ['academic', 'Academic Pro'],
      ['green', 'Green Vibrant'],
      ['purple', 'Purple Vibrant'],
      ['red', 'Red Vibrant'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
      expect(document.documentElement).toHaveAttribute('data-app-theme', theme);
      expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    }
  });

  it('follows system color changes only in system mode and removes the listener afterward', async () => {
    const media = installMatchMedia(false);
    render(<ThemeSelector />);
    openThemeMenu();
    fireEvent.click(screen.getByRole('radio', { name: 'System' }));

    await waitFor(() => expect(media.listenerCount).toBe(1));
    media.setPreference(true);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    media.setPreference(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    await waitFor(() => expect(media.listenerCount).toBe(0));
    media.setPreference(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});
