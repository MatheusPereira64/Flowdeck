import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  ChevronsLeft,
  Menu,
  PanelLeft,
  FileText,
  GitBranch,
  Home,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  BarChart3,
  DatabaseBackup,
  Bot,
  Palette,
  PenTool,
  Plus,
  Search,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMediaQuery } from '../lib/useMediaQuery';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAppearance } from '../lib/appearance';
import { LogoMark } from './Logo';
import { OnboardingProvider } from './Onboarding';
import { RemindersProvider } from '../lib/reminders';
import { RealtimeProvider } from '../lib/realtime';
import { CommandPaletteProvider, shortcutLabel, useCommandPalette } from './CommandPalette';

const RAIL: { to: string; label: string; icon: LucideIcon; match: string[] }[] = [
  { to: '/today', label: 'Meu dia', icon: Sun, match: ['/today'] },
  { to: '/boards', label: 'Quadros', icon: Home, match: ['/boards'] },
  { to: '/chat', label: 'Chat', icon: MessageSquare, match: ['/chat'] },
  { to: '/agents', label: 'Agentes', icon: Bot, match: ['/agents'] },
  { to: '/agenda', label: 'Agenda', icon: CalendarClock, match: ['/agenda'] },
  { to: '/dashboard', label: 'Painel', icon: BarChart3, match: ['/dashboard'] },
  { to: '/drawings', label: 'Desenhos', icon: PenTool, match: ['/drawings'] },
  { to: '/plans', label: 'Planos', icon: GitBranch, match: ['/plans'] },
  { to: '/documents', label: 'Docs', icon: FileText, match: ['/documents'] },
];

const PANEL_KEY = 'flowdeck:panel-open';
function readPanel() {
  try {
    return localStorage.getItem(PANEL_KEY) !== '0';
  } catch {
    return true;
  }
}

const itemClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors ${
    isActive ? 'bg-accent-500/15 font-medium text-zinc-900 dark:text-zinc-50' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60'
  }`;

export function Layout() {
  const { theme, set } = useAppearance();
  const { pathname } = useLocation();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [panelPinned, setPanelPinned] = useState(readPanel);
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_KEY, panelPinned ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [panelPinned]);
  // Fecha a gaveta ao navegar
  useEffect(() => setDrawerOpen(false), [pathname]);

  const togglePanel = () => (wide ? setPanelPinned((v) => !v) : setDrawerOpen((v) => !v));

  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => fetch('/api/health').then((r) => r.ok),
    refetchInterval: 15_000,
    retry: false,
  });

  return (
    <OnboardingProvider>
      <RealtimeProvider>
      <RemindersProvider>
      <CommandPaletteProvider>
      <div className="flex h-full">
        {/* Trilho de ícones (tablet e desktop). Em telas baixas vira só ícones e a lista rola. */}
        <nav className="hidden h-full w-16 shrink-0 flex-col items-center border-r border-zinc-200 bg-zinc-100 md:flex dark:border-zinc-800 dark:bg-zinc-950" aria-label="Principal">
          <NavLink to="/boards" className="shrink-0 pt-3 pb-2 short:pt-2 short:pb-1" title="Flowdeck">
            <LogoMark size={34} className="short:size-7" />
          </NavLink>
          <RailScroll>
            <RailSearch />
            {RAIL.map(({ to, label, icon: Icon, match }) => {
              const active = match.some((m) => pathname.startsWith(m));
              return (
                <NavLink
                  key={to}
                  to={to}
                  title={label}
                  aria-label={label}
                  data-active={active || undefined}
                  className={`${railItem} ${active ? railActive : railIdle}`}
                >
                  <Icon className="size-5 shrink-0" />
                  <span className="short:hidden">{label}</span>
                </NavLink>
              );
            })}
          </RailScroll>
          <div className="flex shrink-0 flex-col items-center gap-1 border-t border-zinc-200 pt-1.5 pb-2 dark:border-zinc-800">
            <NavLink to="/data" title="Dados, backup e acesso" aria-label="Dados" className={({ isActive }) => `${railItem} ${isActive ? railActive : railIdle}`}>
              <DatabaseBackup className="size-5 shrink-0" />
              <span className="short:hidden">Dados</span>
            </NavLink>
            <NavLink to="/settings" title="Aparência" aria-label="Aparência" className={({ isActive }) => `${railItem} ${isActive ? railActive : railIdle}`}>
              <Palette className="size-5 shrink-0" />
              <span className="short:hidden">Aparência</span>
            </NavLink>
            {/* Ações pequenas lado a lado para economizar altura */}
            <div className="flex w-14 items-center justify-between">
              <button onClick={togglePanel} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800" title="Mostrar/ocultar painel" aria-label="Mostrar/ocultar painel">
                <PanelLeft className="size-4" />
              </button>
              <button
                onClick={() => set({ mode: theme === 'dark' ? 'light' : 'dark' })}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                title="Alternar tema"
                aria-label="Alternar tema"
              >
                {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
            </div>
            <span title={health.data ? 'API online' : 'API offline'} className={`size-2 rounded-full ${health.data ? 'bg-emerald-500' : 'bg-red-500'}`} />
          </div>
        </nav>

        {/* Painel fixo (desktop largo) */}
        {wide && panelPinned && <SidePanel onCollapse={() => setPanelPinned(false)} />}

        {/* Gaveta (celular e tablet) */}
        {!wide && drawerOpen && (
          <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
            {/* Em telas baixas a gaveta inteira rola (atalhos + painel), em vez de espremer o painel */}
            <div className="relative flex h-full w-[min(20rem,88vw)] flex-col overflow-y-auto overscroll-contain bg-white shadow-2xl short:block dark:bg-zinc-900">
              <MobileLinks theme={theme} onToggleTheme={() => set({ mode: theme === 'dark' ? 'light' : 'dark' })} />
              <SidePanel onCollapse={() => setDrawerOpen(false)} drawer />
            </div>
          </div>
        )}

        <main className="relative min-w-0 flex-1 overflow-hidden pb-14 md:pb-0">
          <Outlet context={{ theme }} />
        </main>

        {/* Navegação inferior (celular) */}
        <nav className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-stretch border-t border-zinc-200 bg-white/95 backdrop-blur md:hidden dark:border-zinc-800 dark:bg-zinc-950/95" aria-label="Principal">
          {[RAIL[0]!, RAIL[1]!, RAIL[2]!, RAIL.find((r) => r.to === '/documents')!].map(({ to, label, icon: Icon, match }) => {
            const active = match.some((m) => pathname.startsWith(m));
            return (
              <NavLink key={to} to={to} className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${active ? 'text-accent-500' : 'text-zinc-500'}`}>
                <Icon className="size-5" /> {label}
              </NavLink>
            );
          })}
          <button onClick={() => setDrawerOpen(true)} className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-zinc-500">
            <Menu className="size-5" /> Menu
          </button>
        </nav>
      </div>
      </CommandPaletteProvider>
      </RemindersProvider>
      </RealtimeProvider>
    </OnboardingProvider>
  );
}

/** Atalhos de navegação dentro da gaveta (no celular não há trilho). */
function MobileLinks({ theme, onToggleTheme }: { theme: string; onToggleTheme: () => void }) {
  return (
    <div className="shrink-0 border-b border-zinc-200 p-3 md:hidden short:p-2 dark:border-zinc-800">
      <div className="mb-2 flex items-center justify-between short:mb-1">
        <span className="flex items-center gap-2 font-semibold">
          <LogoMark size={26} /> Flowdeck
        </span>
        <button onClick={onToggleTheme} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Alternar tema">
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1 short:grid-cols-5 short:gap-0.5 tiny:grid-cols-6">
        {[...RAIL, { to: '/data', label: 'Dados', icon: DatabaseBackup, match: ['/data'] }, { to: '/settings', label: 'Aparência', icon: Palette, match: ['/settings'] }].map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-lg py-2 text-[10px] leading-tight font-medium short:py-1.5 ${isActive ? 'bg-accent-500/15 text-accent-500' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`
            }
            title={label}
          >
            <Icon className="size-5 shrink-0" />
            <span className="max-w-full truncate px-0.5 tiny:hidden">{label}</span>
          </NavLink>
        ))}
      </div>
    </div>
  );
}

function SidePanel({ onCollapse, drawer }: { onCollapse: () => void; drawer?: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const conversations = useQuery({ queryKey: ['conversations'], queryFn: api.chat.list });
  const trees = useQuery({ queryKey: ['plan-trees'], queryFn: api.planTrees.list });

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const newChat = useMutation({
    mutationFn: api.chat.create,
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      navigate(`/chat/${c.id}`);
    },
  });
  const newDrawing = useMutation({ mutationFn: () => api.drawings.create('Novo desenho'), onSuccess: (d) => navigate(`/drawings/${d.id}`) });
  const newTree = useMutation({
    mutationFn: () => api.planTrees.create('Nova árvore'),
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ['plan-trees'] });
      navigate(`/plans/${t.id}`);
    },
  });

  const newDoc = useMutation({
    mutationFn: () => api.documents.create({ title: 'Sem título' }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      navigate(`/documents/${d.id}`);
    },
  });
  const docs = useQuery({ queryKey: ['documents', '', ''], queryFn: () => api.documents.list() });

  const createItems = [
    { label: 'Quadro', icon: Home, run: () => navigate('/boards?new=1') },
    { label: 'Conversa com IA', icon: MessageSquarePlus, run: () => newChat.mutate() },
    { label: 'Desenho', icon: PenTool, run: () => newDrawing.mutate() },
    { label: 'Árvore de planos', icon: GitBranch, run: () => newTree.mutate() },
    { label: 'Documento', icon: FileText, run: () => newDoc.mutate() },
  ];

  return (
    <aside className={`flex min-h-0 flex-col bg-white dark:bg-zinc-900/40 ${drawer ? 'flex-1 short:min-h-[26rem]' : 'w-64 shrink-0 border-r border-zinc-200 dark:border-zinc-800'}`}>
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <span className="text-base font-semibold">Início</span>
        <div className="flex items-center gap-1">
          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-1 rounded-md bg-accent-500 px-2.5 py-1 text-sm font-medium text-white hover:bg-accent-600">
              <Plus className="size-4" /> Criar
            </button>
            {menuOpen && (
              <div className="absolute top-full right-0 z-30 mt-1 w-48 rounded-lg border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
                {createItems.map(({ label, icon: Icon, run }) => (
                  <button
                    key={label}
                    onClick={() => {
                      setMenuOpen(false);
                      run();
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Icon className="size-4 text-zinc-500" /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button onClick={onCollapse} className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title={drawer ? 'Fechar' : 'Recolher painel'}>
            <ChevronsLeft className="size-4" />
          </button>
        </div>
      </div>

      <PanelSearch />
      <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-2 pb-4">
        <PanelSection title="Quadros">
          {boards.data?.map((b) => (
            <NavLink key={b.id} to={`/boards/${b.id}`} className={itemClass}>
              <span className="size-3 shrink-0 rounded" style={{ background: b.color }} />
              <span className="truncate">{b.name}</span>
            </NavLink>
          ))}
          <NavLink to="/boards?new=1" className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800/60">
            <Plus className="size-3.5" /> Novo quadro
          </NavLink>
        </PanelSection>

        <PanelSection title="Chats com IA">
          {conversations.data?.slice(0, 8).map((c) => (
            <NavLink key={c.id} to={`/chat/${c.id}`} className={itemClass}>
              <MessageSquare className="size-3.5 shrink-0 text-zinc-400" />
              <span className="flex-1 truncate">{c.title}</span>
              <time className="shrink-0 text-[10px] text-zinc-400">{relTime(c.updatedAt)}</time>
            </NavLink>
          ))}
          <button onClick={() => newChat.mutate()} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800/60">
            <Plus className="size-3.5" /> Pergunte, construa, crie
          </button>
        </PanelSection>

        {!!docs.data?.length && (
          <PanelSection title="Documentos">
            {docs.data.slice(0, 6).map((d) => (
              <NavLink key={d.id} to={`/documents/${d.id}`} className={itemClass}>
                <span className="shrink-0 text-sm">{d.emoji}</span>
                <span className="flex-1 truncate">{d.title}</span>
              </NavLink>
            ))}
          </PanelSection>
        )}

        {!!trees.data?.length && (
          <PanelSection title="Árvores de planos">
            {trees.data.slice(0, 5).map((t) => (
              <NavLink key={t.id} to={`/plans/${t.id}`} className={itemClass}>
                <GitBranch className="size-3.5 shrink-0 text-zinc-400" />
                <span className="flex-1 truncate">{t.name}</span>
                {t.nodeCount > 0 && <span className="text-[10px] text-zinc-400">{Math.round((t.doneCount / t.nodeCount) * 100)}%</span>}
              </NavLink>
            ))}
          </PanelSection>
        )}
      </div>
    </aside>
  );
}

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="px-2 pb-1 text-xs font-medium text-zinc-400">{title}</h3>
      <div className="flex flex-col gap-0.5">{children}</div>
    </section>
  );
}

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto', style: 'narrow' });
function relTime(iso: string) {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

const railItem =
  'flex w-14 shrink-0 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] leading-tight font-medium transition-colors short:py-2 tiny:py-1.5';
const railActive = 'bg-accent-500/15 text-accent-500';
const railIdle = 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200';

/** Lista do trilho: rola quando não cabe, esmaece a borda com itens escondidos e mantém o item ativo visível. */
function RailScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const [fade, setFade] = useState({ top: false, bottom: false });
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setFade({ top: el.scrollTop > 2, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 2 });
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update]);
  useEffect(() => {
    ref.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname]);
  return (
    <div
      ref={ref}
      onScroll={update}
      className={`scrollbar-none flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overscroll-contain py-1 short:gap-0.5 ${fade.top ? 'scroll-fade-top' : ''} ${fade.bottom ? 'scroll-fade-bottom' : ''}`}
    >
      {children}
    </div>
  );
}

function RailSearch() {
  const palette = useCommandPalette();
  return (
    <button onClick={palette.open} title={`Buscar (${shortcutLabel})`} aria-label="Buscar" className={`${railItem} ${railIdle}`}>
      <Search className="size-5 shrink-0" />
      <span className="short:hidden">Buscar</span>
    </button>
  );
}

function PanelSearch() {
  const palette = useCommandPalette();
  return (
    <button
      onClick={palette.open}
      className="mx-3 mb-3 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-sm text-zinc-500 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
    >
      <Search className="size-4" />
      <span className="flex-1 text-left">Buscar...</span>
      <kbd className="rounded border border-zinc-300 px-1 text-[10px] dark:border-zinc-700">{shortcutLabel}</kbd>
    </button>
  );
}
