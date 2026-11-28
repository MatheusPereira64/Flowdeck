import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';
export type Theme = 'dark' | 'light';
export type Density = 'comfortable' | 'compact';
export type BoardBg = 'none' | 'tint' | 'gradient';

export type Appearance = { mode: ThemeMode; accent: string; density: Density; boardBg: BoardBg };

const KEY = 'flowdeck:appearance';
export const DEFAULT_APPEARANCE: Appearance = { mode: 'dark', accent: '#6366f1', density: 'comfortable', boardBg: 'tint' };

function load(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_APPEARANCE, ...(JSON.parse(raw) as Partial<Appearance>) };
  } catch {
    /* storage indisponível ou JSON inválido */
  }
  return DEFAULT_APPEARANCE;
}

const prefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;

type Ctx = { appearance: Appearance; theme: Theme; set: (patch: Partial<Appearance>) => void; reset: () => void };
const AppearanceContext = createContext<Ctx | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(load);
  const [systemLight, setSystemLight] = useState(prefersLight);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    const onChange = () => setSystemLight(mq.matches);
    mq?.addEventListener('change', onChange);
    return () => mq?.removeEventListener('change', onChange);
  }, []);

  const theme: Theme = appearance.mode === 'system' ? (systemLight ? 'light' : 'dark') : appearance.mode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    root.style.setProperty('--accent', appearance.accent);
    root.dataset.density = appearance.density;
    root.dataset.boardBg = appearance.boardBg;
    try {
      localStorage.setItem(KEY, JSON.stringify(appearance));
    } catch {
      /* ignore */
    }
  }, [appearance, theme]);

  const value = useMemo<Ctx>(
    () => ({
      appearance,
      theme,
      set: (patch) => setAppearance((a) => ({ ...a, ...patch })),
      reset: () => setAppearance(DEFAULT_APPEARANCE),
    }),
    [appearance, theme],
  );
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error('useAppearance fora do AppearanceProvider');
  return ctx;
}
