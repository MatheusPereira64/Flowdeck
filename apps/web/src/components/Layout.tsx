import { useQuery } from '@tanstack/react-query';
import { CalendarClock, GitBranch, KanbanSquare, Moon, Palette, PenTool, Sun } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../lib/api';
import { useAppearance } from '../lib/appearance';
import { Logo } from './Logo';

const nav = [
  { to: '/boards', label: 'Quadros', icon: KanbanSquare },
  { to: '/agenda', label: 'Agenda', icon: CalendarClock },
  { to: '/drawings', label: 'Desenhos', icon: PenTool },
  { to: '/plans', label: 'Árvores de planos', icon: GitBranch },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
    isActive
      ? 'bg-zinc-200 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50'
      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900'
  }`;

export function Layout() {
  const { theme, set } = useAppearance();
  const toggle = () => set({ mode: theme === 'dark' ? 'light' : 'dark' });
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => fetch('/api/health').then((r) => r.ok),
    refetchInterval: 15_000,
    retry: false,
  });

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="flex items-center gap-2 px-4 py-4">
          <Logo />
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/boards'} className={linkClass}>
              <Icon className="size-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-5 px-4 text-xs font-medium uppercase tracking-wide text-zinc-400">Seus quadros</div>
        <nav className="scrollbar-thin mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
          {boards.data?.map((b) => (
            <NavLink key={b.id} to={`/boards/${b.id}`} className={linkClass}>
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: b.color }} />
              <span className="truncate">{b.name}</span>
            </NavLink>
          ))}
        </nav>
        <div className="px-2 pb-2">
          <NavLink to="/settings" className={linkClass}>
            <Palette className="size-4" /> Aparência
          </NavLink>
        </div>
        <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800">
          <span className="flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${health.data ? 'bg-emerald-500' : 'bg-red-500'}`} />
            {health.data ? 'API online' : 'API offline'}
          </span>
          <button
            onClick={toggle}
            className="rounded-md p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Alternar tema"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-hidden">
        <Outlet context={{ theme }} />
      </main>
    </div>
  );
}
