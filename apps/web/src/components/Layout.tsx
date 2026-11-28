import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  GitBranch,
  Home,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  Bot,
  Palette,
  PenTool,
  Plus,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAppearance } from '../lib/appearance';
import { LogoMark } from './Logo';
import { OnboardingProvider } from './Onboarding';

const RAIL: { to: string; label: string; icon: LucideIcon; match: string[] }[] = [
  { to: '/boards', label: 'Início', icon: Home, match: ['/boards'] },
  { to: '/chat', label: 'Chat', icon: MessageSquare, match: ['/chat'] },
  { to: '/agents', label: 'Agentes', icon: Bot, match: ['/agents'] },
  { to: '/agenda', label: 'Agenda', icon: CalendarClock, match: ['/agenda'] },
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
  const [panelOpen, setPanelOpen] = useState(readPanel);
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_KEY, panelOpen ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [panelOpen]);

  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => fetch('/api/health').then((r) => r.ok),
    refetchInterval: 15_000,
    retry: false,
  });

  return (
    <OnboardingProvider>
    <div className="flex h-full">
      {/* Trilho de ícones */}
      <nav className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-zinc-100 py-3 dark:border-zinc-800 dark:bg-zinc-950" aria-label="Principal">
        <NavLink to="/boards" className="mb-3" title="Flowdeck">
          <LogoMark size={34} />
        </NavLink>
        {RAIL.map(({ to, label, icon: Icon, match }) => {
          const active = match.some((m) => pathname.startsWith(m));
          return (
            <NavLink
              key={to}
              to={to}
              className={`flex w-14 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
                active ? 'bg-accent-500/15 text-accent-500' : 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          );
        })}
        <div className="mt-auto flex flex-col items-center gap-1">
          <NavLink
            to="/settings"
            title="Aparência"
            className={({ isActive }) =>
              `flex w-14 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium ${isActive ? 'bg-accent-500/15 text-accent-500' : 'text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800'}`
            }
          >
            <Palette className="size-5" /> Aparência
          </NavLink>
          <button
            onClick={() => set({ mode: theme === 'dark' ? 'light' : 'dark' })}
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
            title="Alternar tema"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <span title={health.data ? 'API online' : 'API offline'} className={`mt-1 size-2 rounded-full ${health.data ? 'bg-emerald-500' : 'bg-red-500'}`} />
        </div>
      </nav>

      {/* Painel contextual */}
      {panelOpen ? <SidePanel onCollapse={() => setPanelOpen(false)} /> : null}

      <main className="relative min-w-0 flex-1 overflow-hidden">
        {!panelOpen && (
          <button
            onClick={() => setPanelOpen(true)}
            className="absolute top-3 left-1 z-20 rounded-md border border-zinc-200 bg-white p-1 text-zinc-500 shadow-sm hover:text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900"
            title="Mostrar painel"
          >
            <ChevronsRight className="size-4" />
          </button>
        )}
        <Outlet context={{ theme }} />
      </main>
    </div>
    </OnboardingProvider>
  );
}

function SidePanel({ onCollapse }: { onCollapse: () => void }) {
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
    <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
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
          <button onClick={onCollapse} className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Recolher painel">
            <ChevronsLeft className="size-4" />
          </button>
        </div>
      </div>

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
