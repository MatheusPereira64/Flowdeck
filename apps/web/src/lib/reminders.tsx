import { Bell, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type MyDay } from './api';

export type ReminderPrefs = {
  enabled: boolean;
  /** Avisos antes do prazo, em minutos (0 = no horário) */
  leads: number[];
  /** Resumo diário às HH:MM (null = desligado) */
  summaryTime: string | null;
};

const PREFS_KEY = 'flowdeck:reminders';
const SENT_KEY = 'flowdeck:reminders-sent';
const DEFAULT: ReminderPrefs = { enabled: false, leads: [0, 60], summaryTime: '08:00' };
const CHECK_EVERY = 30_000;
const MAX_LATE = 3 * 60 * 60_000; // não avisa sobre algo que deveria ter tocado há mais de 3h

export const LEAD_OPTIONS = [
  { value: 0, label: 'No horário' },
  { value: 15, label: '15 min antes' },
  { value: 60, label: '1 hora antes' },
  { value: 180, label: '3 horas antes' },
  { value: 1440, label: '1 dia antes' },
];

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function readSent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

type Toast = { id: string; title: string; body: string; href?: string };
type Ctx = {
  prefs: ReminderPrefs;
  setPrefs: (p: Partial<ReminderPrefs>) => void;
  permission: NotificationPermission | 'unsupported';
  requestPermission: () => Promise<void>;
  test: () => void;
};
const RemindersContext = createContext<Ctx | null>(null);
export const useReminders = () => {
  const c = useContext(RemindersContext);
  if (!c) throw new Error('useReminders fora do RemindersProvider');
  return c;
};

const leadText = (m: number) => (m === 0 ? 'agora' : m < 60 ? `em ${m} min` : m < 1440 ? `em ${m / 60}h` : 'amanhã');

/**
 * Lembretes de prazo enquanto o Flowdeck está aberto numa aba do navegador.
 * Usa notificações do sistema quando a aba está em segundo plano (se permitido) e um aviso no app quando visível.
 */
export function RemindersProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [prefs, setPrefsState] = useState<ReminderPrefs>(() => read(PREFS_KEY, DEFAULT));
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(supported ? Notification.permission : 'unsupported');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const sent = useRef<Set<string>>(new Set(readSent()));

  const setPrefs = useCallback((p: Partial<ReminderPrefs>) => {
    setPrefsState((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const markSent = (key: string) => {
    sent.current.add(key);
    try {
      localStorage.setItem(SENT_KEY, JSON.stringify([...sent.current].slice(-400)));
    } catch {
      /* ignore */
    }
  };

  const notify = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const canSystem = supported && Notification.permission === 'granted';
      if (canSystem && document.visibilityState !== 'visible') {
        const n = new Notification(t.title, { body: t.body, icon: '/favicon.svg', tag: t.href ?? t.title });
        n.onclick = () => {
          window.focus();
          if (t.href) navigate(t.href);
          n.close();
        };
        return;
      }
      const id = crypto.randomUUID();
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 12_000);
    },
    [navigate, supported],
  );

  const check = useCallback(async () => {
    if (!prefs.enabled) return;
    let day: MyDay;
    try {
      day = await api.cards.today();
    } catch {
      return;
    }
    const now = Date.now();
    for (const c of [...day.overdue, ...day.today, ...day.inProgress, ...day.upcoming]) {
      if (!c.dueDate || c.completedAt) continue;
      const due = new Date(c.dueDate).getTime();
      for (const lead of prefs.leads) {
        const fireAt = due - lead * 60_000;
        const key = `${c.id}|${c.dueDate}|${lead}`;
        if (now >= fireAt && now - fireAt < MAX_LATE && !sent.current.has(key)) {
          markSent(key);
          const time = new Date(due).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          notify({
            title: lead === 0 ? `⏰ Prazo agora: ${c.title}` : `🔔 ${c.title} vence ${leadText(lead)}`,
            body: `${c.boardName} · ${c.columnName} · ${lead >= 1440 ? new Date(due).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : time}`,
            href: `/boards/${c.boardId}?card=${c.id}`,
          });
        }
      }
    }
    // Resumo diário
    if (prefs.summaryTime) {
      const [h, m] = prefs.summaryTime.split(':').map(Number);
      const at = new Date();
      at.setHours(h ?? 8, m ?? 0, 0, 0);
      const key = `summary|${at.toDateString()}`;
      if (now >= at.getTime() && now - at.getTime() < 12 * 60 * 60_000 && !sent.current.has(key)) {
        markSent(key);
        const parts = [`${day.today.length} para hoje`];
        if (day.overdue.length) parts.push(`${day.overdue.length} atrasado(s)`);
        if (day.inProgress.length) parts.push(`${day.inProgress.length} em andamento`);
        notify({ title: '☀️ Seu dia no Flowdeck', body: parts.join(' · '), href: '/today' });
      }
    }
  }, [prefs, notify]);

  useEffect(() => {
    if (!prefs.enabled) return;
    void check();
    const t = setInterval(() => void check(), CHECK_EVERY);
    const onVisible = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [prefs.enabled, check]);

  const value = useMemo<Ctx>(
    () => ({
      prefs,
      setPrefs,
      permission,
      requestPermission: async () => {
        if (!supported) return;
        setPermission(await Notification.requestPermission());
      },
      test: () => notify({ title: '🔔 Lembretes ativados', body: 'É assim que você vai ser avisado dos prazos.', href: '/today' }),
    }),
    [prefs, setPrefs, permission, supported, notify],
  );

  return (
    <RemindersContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-3 bottom-16 z-[70] flex w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2 md:right-4 md:bottom-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <Bell className="mt-0.5 size-4 shrink-0 text-accent-500" />
            <button
              className="min-w-0 flex-1 text-left"
              onClick={() => {
                if (t.href) navigate(t.href);
                setToasts((ts) => ts.filter((x) => x.id !== t.id));
              }}
            >
              <div className="text-sm font-semibold">{t.title}</div>
              <div className="truncate text-xs text-zinc-500">{t.body}</div>
            </button>
            <button onClick={() => setToasts((ts) => ts.filter((x) => x.id !== t.id))} className="rounded p-0.5 text-zinc-400 hover:text-zinc-700" aria-label="Fechar">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </RemindersContext.Provider>
  );
}
