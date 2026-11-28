import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Popover } from '../components/Popover';
import { RemindersSettings } from '../components/RemindersSettings';
import { useReminders } from '../lib/reminders';
import { AlarmClock, Bell, BellRing, CalendarClock, CalendarPlus, Circle, CircleCheck, Flame, Loader2, PlayCircle, Repeat, Sparkles, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, ErrorBox } from '../components/ui';
import { api, type MyDayItem } from '../lib/api';
import { formatDue, PRIORITY_META } from '../lib/format';

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 } as const;
const byPriority = (a: MyDayItem, b: MyDayItem) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.dueDate ?? '').localeCompare(b.dueDate ?? '');

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/** Mesma hora do prazo, N dias depois (ou 18h se não houver prazo). */
function postpone(item: MyDayItem, days: number) {
  const base = item.dueDate ? new Date(item.dueDate) : new Date(new Date().setHours(18, 0, 0, 0));
  const today = new Date();
  // Atrasado: adiar significa "a partir de hoje"
  if (base < today) base.setFullYear(today.getFullYear(), today.getMonth(), today.getDate());
  base.setDate(base.getDate() + days);
  const shift = item.dueDate ? base.getTime() - new Date(item.dueDate).getTime() : 0;
  return {
    dueDate: base.toISOString(),
    startDate: item.startDate && shift ? new Date(new Date(item.startDate).getTime() + shift).toISOString() : item.startDate,
  };
}

export function TodayPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const day = useQuery({ queryKey: ['today'], queryFn: api.cards.today, refetchInterval: 30_000 });
  const reminders = useReminders();
  const [bellOpen, setBellOpen] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['today'] });
    qc.invalidateQueries({ queryKey: ['board'] });
    qc.invalidateQueries({ queryKey: ['agenda'] });
  };
  const complete = useMutation({ mutationFn: (id: string) => api.cards.complete(id), onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { dueDate: string | null; startDate?: string | null } }) => api.cards.update(id, patch),
    onSuccess: refresh,
  });
  const plan = useMutation({
    mutationFn: async () => {
      const c = await api.chat.create();
      return c.id;
    },
    onSuccess: (id) =>
      navigate(`/chat/${id}?prompt=${encodeURIComponent('Planeje meu dia: veja o que está atrasado, o que vence hoje e o que está em andamento, sugira a ordem do que fazer e o que posso adiar.')}`),
  });

  if (day.error) return <ErrorBox error={day.error} />;
  const now = new Date();
  const d = day.data;
  const pct = d && d.stats.planned ? Math.round((d.stats.done / d.stats.planned) * 100) : 0;

  const row = (item: MyDayItem, opts: { done?: boolean; showDate?: boolean } = {}) => (
    <li key={item.id} className="group flex items-start gap-3 px-3 py-2.5 hover:bg-zinc-50 md:px-4 dark:hover:bg-zinc-800/40">
      <button
        onClick={() => !opts.done && complete.mutate(item.id)}
        disabled={opts.done || complete.isPending}
        className="mt-0.5 shrink-0 text-zinc-400 hover:text-emerald-500"
        title={opts.done ? 'Concluído' : 'Concluir'}
        aria-label={opts.done ? 'Concluído' : `Concluir ${item.title}`}
      >
        {opts.done ? <CircleCheck className="size-5 fill-emerald-500 text-white dark:text-zinc-900" /> : complete.isPending && complete.variables === item.id ? <Loader2 className="size-5 animate-spin" /> : <Circle className="size-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <Link to={`/boards/${item.boardId}?card=${item.id}`} className={`block truncate text-sm font-medium hover:text-accent-500 ${opts.done ? 'text-zinc-400 line-through' : ''}`}>
          {item.title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-sm" style={{ background: item.boardColor }} />
            {item.boardName} · {item.columnName}
          </span>
          {item.dueDate && (
            <span className="flex items-center gap-1">
              <CalendarClock className="size-3" />
              {opts.showDate ? formatDue(item.dueDate, true) : new Date(item.dueDate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {item.recurrence && <Repeat className="size-3 text-accent-500" aria-label="Recorrente" />}
          {item.priority !== 'none' && <span className={`rounded px-1.5 py-px ${PRIORITY_META[item.priority].className}`}>{PRIORITY_META[item.priority].label}</span>}
          {item.labels.map((l) => (
            <span key={l.name} className="rounded-sm px-1.5 py-px font-semibold text-white" style={{ background: l.color }}>
              {l.name}
            </span>
          ))}
        </div>
      </div>
      {!opts.done && (
        <div className="flex shrink-0 gap-1 md:opacity-0 md:group-hover:opacity-100">
          <button
            onClick={() => update.mutate({ id: item.id, patch: postpone(item, 1) })}
            className="flex items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            title="Adiar para amanhã"
          >
            <AlarmClock className="size-3.5" /> <span className="hidden sm:inline">Amanhã</span>
          </button>
          {!item.dueDate || new Date(item.dueDate) >= new Date(new Date().setHours(24, 0, 0, 0)) ? (
            <button
              onClick={() => update.mutate({ id: item.id, patch: { dueDate: new Date(new Date().setHours(18, 0, 0, 0)).toISOString() } })}
              className="flex items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              title="Fazer hoje (prazo às 18h)"
            >
              <CalendarPlus className="size-3.5" /> <span className="hidden sm:inline">Hoje</span>
            </button>
          ) : null}
        </div>
      )}
    </li>
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
        <header className="flex flex-wrap items-center gap-4">
          <ProgressRing pct={pct} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold">{greeting(now)}! ☀️</h1>
            <p className="text-sm text-zinc-500 first-letter:uppercase">
              {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
              {d && ` · ${d.stats.done} de ${d.stats.planned} concluídos`}
            </p>
          </div>
          <div className="relative">
            <button
              onClick={() => setBellOpen((v) => !v)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${reminders.prefs.enabled ? 'border-accent-500/50 text-accent-500' : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'}`}
              title="Lembretes"
            >
              {reminders.prefs.enabled ? <BellRing className="size-4" /> : <Bell className="size-4" />}
              <span className="hidden sm:inline">Lembretes</span>
            </button>
            <Popover open={bellOpen} onClose={() => setBellOpen(false)} title="Lembretes" align="right" width="w-80">
              <RemindersSettings />
            </Popover>
          </div>
          <button
            onClick={() => plan.mutate()}
            disabled={plan.isPending}
            className="flex items-center gap-2 rounded-lg bg-accent-500 px-3 py-2 text-sm font-medium text-white hover:bg-accent-600"
          >
            <Sparkles className="size-4" /> Planejar meu dia com o agente
          </button>
        </header>

        {!d ? (
          <p className="text-sm text-zinc-500">Carregando...</p>
        ) : d.overdue.length + d.today.length + d.inProgress.length + d.upcoming.length + d.doneToday.length === 0 ? (
          <EmptyState>Nada por aqui. Adicione prazos aos seus cards para vê-los no seu dia.</EmptyState>
        ) : (
          <>
            {d.overdue.length > 0 && (
              <Section icon={<Flame className="size-4 text-red-500" />} title="Atrasados" count={d.overdue.length} tone="red">
                {d.overdue.sort(byPriority).map((i) => row(i, { showDate: true }))}
              </Section>
            )}
            <Section icon={<Sun className="size-4 text-amber-500" />} title="Hoje" count={d.today.length}>
              {d.today.length ? d.today.map((i) => row(i)) : <li className="px-4 py-3 text-sm text-zinc-500">Nenhum prazo para hoje. 🎉</li>}
            </Section>
            {d.inProgress.length > 0 && (
              <Section icon={<PlayCircle className="size-4 text-sky-500" />} title="Em andamento" count={d.inProgress.length}>
                {d.inProgress.sort(byPriority).map((i) => row(i, { showDate: true }))}
              </Section>
            )}
            {d.upcoming.length > 0 && (
              <Section icon={<CalendarClock className="size-4 text-violet-500" />} title="Próximos 7 dias" count={d.upcoming.length}>
                {d.upcoming.map((i) => row(i, { showDate: true }))}
              </Section>
            )}
            {d.doneToday.length > 0 && (
              <Section icon={<CircleCheck className="size-4 text-emerald-500" />} title="Concluídos hoje" count={d.doneToday.length} collapsedByDefault>
                {d.doneToday.map((i) => row(i, { done: true }))}
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Section({ icon, title, count, children, tone, collapsedByDefault }: { icon: ReactNode; title: string; count: number; children: ReactNode; tone?: 'red'; collapsedByDefault?: boolean }) {
  return (
    <details open={!collapsedByDefault} className="group/s">
      <summary className="mb-2 flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
        {icon} {title}
        <span className={`rounded-full px-2 text-xs ${tone === 'red' ? 'bg-red-500/15 text-red-500' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'}`}>{count}</span>
      </summary>
      <ul className={`divide-y divide-zinc-100 overflow-hidden rounded-xl border bg-white dark:divide-zinc-800 dark:bg-zinc-900 ${tone === 'red' ? 'border-red-500/30' : 'border-zinc-200 dark:border-zinc-800'}`}>{children}</ul>
    </details>
  );
}

function ProgressRing({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`${pct}% do dia concluído`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-zinc-200 dark:stroke-zinc-800" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" stroke="var(--accent)" strokeDasharray={c} strokeDashoffset={c - (pct / 100) * c} className="transition-all" />
      </svg>
      <span className="text-sm font-bold">{pct}%</span>
    </div>
  );
}
