import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bot,
  CalendarClock,
  CheckCircle2,
  FileText,
  GitBranch,
  KanbanSquare,
  LayoutGrid,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  Palette,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type SearchHit } from '../lib/api';
import { useAppearance } from '../lib/appearance';

const Ctx = createContext<{ open: () => void } | null>(null);
export const useCommandPalette = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCommandPalette fora do provider');
  return c;
};

type Item = {
  key: string;
  group: string;
  icon: LucideIcon | null;
  emoji?: string;
  color?: string;
  title: string;
  subtitle?: string;
  snippet?: string | null;
  done?: boolean;
  run: () => void | Promise<void>;
};

const TYPE_META: Record<SearchHit['type'], { group: string; icon: LucideIcon }> = {
  card: { group: 'Cards', icon: KanbanSquare },
  document: { group: 'Documentos', icon: FileText },
  board: { group: 'Quadros', icon: LayoutGrid },
  plan: { group: 'Árvores de planos', icon: GitBranch },
  drawing: { group: 'Desenhos', icon: PenTool },
  conversation: { group: 'Conversas', icon: MessageSquare },
};

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

/** Destaca o termo buscado. */
function Highlight({ text, q }: { text: string; q: string }) {
  if (q.length < 2) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-accent-500/25 text-inherit">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        // O Excalidraw usa Ctrl+K para links: lá dentro, deixa passar
        if ((e.target as HTMLElement | null)?.closest?.('.excalidraw')) return;
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);
  return (
    <Ctx.Provider value={value}>
      {children}
      {open && <Palette_ onClose={() => setOpen(false)} />}
    </Ctx.Provider>
  );
}

function Palette_({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { theme, set } = useAppearance();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 150);
    return () => clearTimeout(t);
  }, [q]);
  const results = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2, placeholderData: (p) => p });

  const go = useCallback(
    (href: string) => {
      onClose();
      navigate(href);
    },
    [navigate, onClose],
  );

  const items = useMemo<Item[]>(() => {
    const nav: Item[] = [
      { key: 'nav-today', group: 'Ir para', icon: Sun, title: 'Meu dia', run: () => go('/today') },
      { key: 'nav-boards', group: 'Ir para', icon: LayoutGrid, title: 'Quadros', run: () => go('/boards') },
      { key: 'nav-chat', group: 'Ir para', icon: MessageSquare, title: 'Chat', run: () => go('/chat') },
      { key: 'nav-dash', group: 'Ir para', icon: BarChart3, title: 'Painel (métricas)', run: () => go('/dashboard') },
      { key: 'nav-agenda', group: 'Ir para', icon: CalendarClock, title: 'Agenda', run: () => go('/agenda') },
      { key: 'nav-docs', group: 'Ir para', icon: FileText, title: 'Documentos', run: () => go('/documents') },
      { key: 'nav-plans', group: 'Ir para', icon: GitBranch, title: 'Árvores de planos', run: () => go('/plans') },
      { key: 'nav-draw', group: 'Ir para', icon: PenTool, title: 'Desenhos', run: () => go('/drawings') },
      { key: 'nav-agents', group: 'Ir para', icon: Bot, title: 'Agentes', run: () => go('/agents') },
      { key: 'nav-settings', group: 'Ir para', icon: Palette, title: 'Aparência', run: () => go('/settings') },
    ];
    const actions: Item[] = [
      {
        key: 'act-chat',
        group: 'Ações',
        icon: MessageSquarePlus,
        title: 'Nova conversa com IA',
        run: async () => {
          const c = await api.chat.create();
          qc.invalidateQueries({ queryKey: ['conversations'] });
          go(`/chat/${c.id}`);
        },
      },
      {
        key: 'act-doc',
        group: 'Ações',
        icon: Plus,
        title: 'Novo documento',
        run: async () => {
          const d = await api.documents.create({ title: q.trim() && !debounced ? q.trim() : 'Sem título' });
          qc.invalidateQueries({ queryKey: ['documents'] });
          go(`/documents/${d.id}`);
        },
      },
      { key: 'act-board', group: 'Ações', icon: Plus, title: 'Novo quadro', run: () => go('/boards?new=1') },
      {
        key: 'act-theme',
        group: 'Ações',
        icon: theme === 'dark' ? Sun : Moon,
        title: theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro',
        run: () => {
          set({ mode: theme === 'dark' ? 'light' : 'dark' });
          onClose();
        },
      },
    ];
    const term = q.trim().toLowerCase();
    const filter = (list: Item[]) => (term ? list.filter((i) => i.title.toLowerCase().includes(term)) : list);
    const hits: Item[] = (debounced.length >= 2 ? (results.data ?? []) : []).map((h) => ({
      key: `${h.type}-${h.id}`,
      group: TYPE_META[h.type].group,
      icon: h.emoji ? null : TYPE_META[h.type].icon,
      emoji: h.emoji,
      color: h.color,
      title: h.title,
      subtitle: h.subtitle,
      snippet: h.snippet,
      done: h.done,
      run: () => go(h.href),
    }));
    const ask: Item[] =
      term.length >= 3
        ? [
            {
              key: 'ask',
              group: 'Agente',
              icon: Sparkles,
              title: `Perguntar ao agente: “${q.trim()}”`,
              run: async () => {
                const c = await api.chat.create();
                qc.invalidateQueries({ queryKey: ['conversations'] });
                go(`/chat/${c.id}?prompt=${encodeURIComponent(q.trim())}`);
              },
            },
          ]
        : [];
    return [...hits, ...filter(actions), ...filter(nav), ...ask];
  }, [q, debounced, results.data, go, qc, theme, set, onClose]);

  useEffect(() => setActive(0), [debounced, q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void items[active]?.run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/50 p-3 pt-[10vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Busca e comandos"
        className="flex max-h-[70vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Search className="size-5 shrink-0 text-zinc-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Buscar cards, documentos, quadros, planos... ou digite um comando"
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-zinc-400"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={`palette-item-${active}`}
          />
          {results.isFetching && <span className="size-4 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />}
          <kbd className="hidden rounded border border-zinc-300 px-1.5 text-xs text-zinc-500 sm:inline dark:border-zinc-700">Esc</kbd>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" className="scrollbar-thin overflow-y-auto p-2">
          {debounced.length >= 2 && results.data?.length === 0 && !results.isFetching && (
            <p className="px-3 py-4 text-center text-sm text-zinc-500">Nada encontrado para “{debounced}”.</p>
          )}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            const Icon = it.icon;
            return (
              <div key={it.key}>
                {header && <div className="px-3 pt-3 pb-1 text-xs font-semibold text-zinc-400">{header}</div>}
                <button
                  id={`palette-item-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => void it.run()}
                  className={`flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left ${i === active ? 'bg-accent-500/15' : ''}`}
                >
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center">
                    {it.emoji ? <span>{it.emoji}</span> : Icon ? <Icon className="size-4 text-zinc-500" style={it.color ? { color: it.color } : undefined} /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`flex items-center gap-1.5 truncate text-sm ${it.done ? 'text-zinc-400 line-through' : ''}`}>
                      {it.done && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />}
                      <Highlight text={it.title} q={debounced} />
                    </span>
                    {(it.subtitle || it.snippet) && (
                      <span className="block truncate text-xs text-zinc-500">
                        {it.subtitle}
                        {it.snippet && (
                          <>
                            {it.subtitle && ' — '}
                            <Highlight text={it.snippet} q={debounced} />
                          </>
                        )}
                      </span>
                    )}
                  </span>
                  {i === active && <kbd className="hidden self-center text-xs text-zinc-400 sm:inline">↵</kbd>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="hidden items-center gap-4 border-t border-zinc-200 px-4 py-2 text-xs text-zinc-500 sm:flex dark:border-zinc-800">
          <span>↑↓ navegar</span>
          <span>↵ abrir</span>
          <span>Esc fechar</span>
          <span className="ml-auto">{shortcutLabel} abre de qualquer lugar</span>
        </div>
      </div>
    </div>
  );
}
