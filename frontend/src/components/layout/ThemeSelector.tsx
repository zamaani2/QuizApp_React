import { useState, useEffect, useRef, type FC } from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  applyThemeMode,
  getStoredThemeMode,
  listenForSystemTheme,
  persistThemeMode,
  type ThemeMode,
} from '../../utils/themeMode';

export type AccentTheme = 'academic' | 'green' | 'purple' | 'red';
export type { ThemeMode } from '../../utils/themeMode';

interface ThemeOption {
  id: AccentTheme;
  name: string;
  subtitle: string;
  dotColor: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'academic',
    name: 'Academic Pro',
    subtitle: 'Classic school navy',
    dotColor: '#1e40af',
  },
  {
    id: 'green',
    name: 'Green Vibrant',
    subtitle: 'Fresh emerald energy',
    dotColor: '#047857',
  },
  {
    id: 'purple',
    name: 'Purple Vibrant',
    subtitle: 'Elegant royal violet',
    dotColor: '#7c3aed',
  },
  {
    id: 'red',
    name: 'Red Vibrant',
    subtitle: 'Bold energetic red',
    dotColor: '#dc2626',
  },
];

export const ThemeSelector: FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [currentTheme, setCurrentTheme] = useState<AccentTheme>('academic');
  const [currentMode, setCurrentMode] = useState<ThemeMode>('system');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();

  // Initialize theme mode and accent from localStorage on mount
  useEffect(() => {
    try {
      const storedTheme = localStorage.getItem('preferredTheme') as AccentTheme;
      if (storedTheme && ['academic', 'green', 'purple', 'red'].includes(storedTheme)) {
        setCurrentTheme(storedTheme);
        applyAccentTheme(storedTheme);
      }

    } catch {
      // Accent preference storage is optional.
    }
    const storedMode = getStoredThemeMode();
    setCurrentMode(storedMode);
    applyThemeMode(storedMode);

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Listen for system theme changes when mode is 'system'
  useEffect(() => {
    return listenForSystemTheme(currentMode);
  }, [currentMode]);

  const applyMode = (mode: ThemeMode) => {
    setCurrentMode(mode);
    applyThemeMode(mode);
    persistThemeMode(mode);
  };

  const applyAccentTheme = (theme: AccentTheme) => {
    setCurrentTheme(theme);
    const themeClasses = [
      'academic-pro-theme-page',
      'green-theme-page',
      'purple-theme-page',
      'red-theme-page',
    ];
    const activeClass = theme === 'academic' ? themeClasses[0] : `${theme}-theme-page`;

    themeClasses.forEach((cls) => {
      document.documentElement.classList.remove(cls);
      document.body.classList.remove(cls);
    });

    document.documentElement.classList.add(activeClass);
    document.body.classList.add(activeClass);
    document.documentElement.setAttribute('data-app-theme', theme);

    try {
      localStorage.setItem('preferredTheme', theme);
    } catch {
      // ignore
    }
  };

  const handleSelectAccent = (theme: AccentTheme) => {
    applyAccentTheme(theme);
  };

  return (
    <div className="core-theme" ref={dropdownRef}>
      <button
        className="core-theme__trigger"
        type="button"
        aria-expanded={isOpen}
        aria-label="Appearance and theme preferences"
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="core-theme__swatch" aria-hidden="true" />
        <span className="core-theme__label">Theme</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="core-theme__menu"
            role="group"
            aria-label="Appearance and theme"
            initial={{ opacity: 0, y: shouldReduceMotion ? 0 : -6, scale: shouldReduceMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: shouldReduceMotion ? 0 : -6, scale: shouldReduceMotion ? 1 : 0.98 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.15, ease: 'easeOut' }}
          >
            <div className="core-theme__title">Appearance</div>
            <div className="core-theme__modes" role="radiogroup" aria-label="Theme mode">
              <button
                type="button"
                className={`core-theme__mode-btn ${currentMode === 'light' ? 'is-active' : ''}`}
                onClick={() => applyMode('light')}
                role="radio"
                aria-checked={currentMode === 'light'}
                title="Light mode"
              >
                <Sun size={14} aria-hidden="true" />
                <span>Light</span>
              </button>
              <button
                type="button"
                className={`core-theme__mode-btn ${currentMode === 'dark' ? 'is-active' : ''}`}
                onClick={() => applyMode('dark')}
                role="radio"
                aria-checked={currentMode === 'dark'}
                title="Dark mode"
              >
                <Moon size={14} aria-hidden="true" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                className={`core-theme__mode-btn ${currentMode === 'system' ? 'is-active' : ''}`}
                onClick={() => applyMode('system')}
                role="radio"
                aria-checked={currentMode === 'system'}
                title="System preference"
              >
                <Monitor size={14} aria-hidden="true" />
                <span>System</span>
              </button>
            </div>

            <div className="core-theme__divider" role="separator" />

            <div className="core-theme__title">Theme Accent</div>
            <div>
              {THEME_OPTIONS.map((opt) => {
                const isActive = currentTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`core-theme__option ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleSelectAccent(opt.id)}
                    aria-pressed={isActive}
                  >
                    <span
                      className="core-theme__option-swatch"
                      style={{ backgroundColor: opt.dotColor }}
                    />
                    <span className="core-theme__option-copy">
                      <strong>{opt.name}</strong>
                      <small>{opt.subtitle}</small>
                    </span>
                    {isActive && <Check className="core-theme__check" size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
