import type { Dashboard } from '@kanban/core/types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlarmClock, BarChart3, CheckCircle2, Clock, Hourglass, Inbox, Loader2, PauseCircle, PlusCircle, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorBox } from '../components/ui';
import { api } from '../lib/api';
import { PRIORITY_META } from '../lib/format';

const weekFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

const PRIORITY_COLOR: Record<string, string> = {
  urgent: 'bg-red-500',
  high: 'bg-orange-500',
  medium: 'bg-amber-500',
  low: 'bg-sky-500',
  none: 'bg-zinc-400',
};

function actorLabel(actor: string) {
  if (actor === 'user') return 'Você';
  if (actor === 'routine') return 'Rotinas';
  if (actor.startsWith('automation:')) return 'Automações';
  return actor.replace(/^agent:/, 'Agente ');
}

function Panel({ title, icon, children, className = '' }: { title: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 ${className}`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value, icon, tone = '', hint }: { label: string; value: number | string; icon: ReactNode; tone?: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900" title={hint}>
      <div className="flex items-center gap-1.5 text-xs text-zinc-500">
        {icon}
        {label}
      </div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

/** Barras agrupadas: concluídos x criados por semana. */
function WeeklyChart({ data }: { data: Dashboard['perWeek'] }) {
  const max = Math.max(1, ...data.flatMap((w) => [w.completed, w.created]));
  return (
    <div>
      <div className="flex h-44 items-end gap-1.5 sm:gap-3" role="img" aria-label="Cards concluídos e criados por semana">
        {data.map((w) => (
          <div key={w.week} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <div className="flex h-full items-end justify-center gap-0.5">
              {(['completed', 'created'] as const).map((k) => (
                <div key={k} className="flex h-full w-1/2 max-w-5 flex-col justify-end">
                  {w[k] > 0 && <span className="mb-0.5 text-center text-[10px] text-zinc-500 tabular-nums">{w[k]}</span>}
                  <div
                    className={`w-full rounded-t ${k === 'completed' ? 'bg-emerald-500' : 'bg-accent-500/40'}`}
                    style={{ height: `${(w[k] / max) * 100}%`, minHeight: w[k] ? 3 : 0 }}
                    title={`${k === 'completed' ? 'Concluídos' : 'Criados'}: ${w[k]} (semana de ${weekFmt.format(new Date(`${w.week}T12:00:00`))})`}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 border-t border-zinc-200 pt-1.5 sm:gap-3 dark:border-zinc-800">
        {data.map((w, i) => (
          <div key={w.week} className="min-w-0 flex-1 truncate text-center text-[10px] text-zinc-500">
            {i === data.length - 1 ? "Esta" : weekFmt.format(new Date(`${w.week}T12:00:00`)).replace(" de ", " ").replace(".", "")}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-4 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-emerald-500" /> Concluídos
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent-500/40" /> Criados
        </span>
      </div>
    </div>
  );
}

function HBar({ label, sub, value, max, display, color = 'bg-accent-500' }: { label: ReactNode; sub?: string; value: number; max: number; display: string; color?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate">
          {label}
          {sub && <span className="ml-1.5 text-xs text-zinc-500">{sub}</span>}
        </span>
        <span className="shrink-0 text-xs text-zinc-500 tabular-nums">{display}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${max ? Math.max((value / max) * 100, value ? 2 : 0) : 0}%` }} />
      </div>
    </div>
  );
}

const days = (n: number) => (n < 1 ? `${Math.round(n * 24)} h` : `${n.toLocaleString('pt-BR')} ${n === 1 ? 'dia' : 'dias'}`);

export function DashboardPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const boardId = params.get('board') ?? '';
  const [weeks, setWeeks] = useState(8);
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const dash = useQuery({
    queryKey: ['dashboard', boardId, weeks],
    queryFn: () => api.dashboard({ boardId: boardId || undefined, weeks }),
    refetchInterval: 60_000,
  });
  const review = useMutation({
    mutationFn: () => api.chat.create(),
    onSuccess: (c) =>
      navigate(
        `/chat/${c.id}?prompt=${encodeURIComponent(
          `Analise o painel de métricas${dash.data?.board ? ` do quadro "${dash.data.board.name}"` : ''} (use get_dashboard): como está meu ritmo, onde os cards estão travando, o que está parado ou atrasado, e sugira 3 ações práticas para esta semana.`,
        )}`,
      ),
  });

  if (dash.error) return <ErrorBox error={dash.error} />;
  const d = dash.data;
  const showBoardCol = !boardId;
  const maxTime = Math.max(0, ...(d?.timeByColumn.map((t) => t.avgDays) ?? []));
  const maxCol = Math.max(0, ...(d?.byColumn.map((c) => c.count) ?? []));
  const openTotal = d?.byPriority.reduce((s, p) => s + p.count, 0) ?? 0;
  const maxActor = Math.max(0, ...(d?.actors.map((a) => a.count) ?? []));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <BarChart3 className="size-6 text-accent-500" /> Painel
            </h1>
            <p className="text-sm text-zinc-500">Ritmo, gargalos e o que está parado{d?.board ? ` em ${d.board.name}` : ' em todos os quadros'}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Quadro"
              value={boardId}
              onChange={(e) => setParams(e.target.value ? { board: e.target.value } : {}, { replace: true })}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="">Todos os quadros</option>
              {boards.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Período"
              value={weeks}
              onChange={(e) => setWeeks(Number(e.target.value))}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              {[4, 8, 12, 26].map((w) => (
                <option key={w} value={w}>
                  Últimas {w} semanas
                </option>
              ))}
            </select>
            <button
              onClick={() => review.mutate()}
              disabled={!d || review.isPending}
              className="flex items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-500 disabled:opacity-60"
            >
              {review.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Analisar com IA
            </button>
          </div>
        </header>

        {!d ? (
          <div className="grid h-60 place-items-center text-zinc-500">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Abertos" value={d.summary.open} icon={<Inbox className="size-3.5" />} />
              <Stat label="Concluídos na semana" value={d.summary.doneThisWeek} icon={<CheckCircle2 className="size-3.5" />} tone="text-emerald-500" />
              <Stat label="Criados na semana" value={d.summary.createdThisWeek} icon={<PlusCircle className="size-3.5" />} />
              <Stat label="Atrasados" value={d.summary.overdue} icon={<AlarmClock className="size-3.5" />} tone={d.summary.overdue ? 'text-red-500' : ''} />
              <Stat label="Vencem em 7 dias" value={d.summary.dueNext7} icon={<Clock className="size-3.5" />} tone={d.summary.dueNext7 ? 'text-amber-500' : ''} />
              <Stat
                label="Parados"
                value={d.summary.stale}
                icon={<PauseCircle className="size-3.5" />}
                tone={d.summary.stale ? 'text-orange-500' : ''}
                hint={`Abertos sem alteração há ${d.staleDays}+ dias`}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="Concluídos x criados por semana" icon={<CheckCircle2 className="size-4 text-emerald-500" />} className="lg:col-span-2">
                <WeeklyChart data={d.perWeek} />
                <p className="mt-2 text-xs text-zinc-500">
                  Média de {d.summary.avgCompletedPerWeek.toLocaleString('pt-BR')} concluído(s) por semana nas semanas anteriores.
                </p>
              </Panel>

              <Panel title="Abertos por prioridade" icon={<Inbox className="size-4 text-zinc-500" />}>
                {openTotal === 0 ? (
                  <p className="text-sm text-zinc-500">Nenhum card aberto. 🎉</p>
                ) : (
                  <>
                    <div className="mb-3 flex h-3 overflow-hidden rounded-full">
                      {d.byPriority
                        .filter((p) => p.count)
                        .map((p) => (
                          <div key={p.priority} className={PRIORITY_COLOR[p.priority]} style={{ width: `${(p.count / openTotal) * 100}%` }} title={`${PRIORITY_META[p.priority].label}: ${p.count}`} />
                        ))}
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {d.byPriority.map((p) => (
                        <li key={p.priority} className="flex items-center gap-2">
                          <span className={`size-2.5 rounded-sm ${PRIORITY_COLOR[p.priority]}`} />
                          <span className="flex-1">{PRIORITY_META[p.priority].label}</span>
                          <span className="text-zinc-500 tabular-nums">{p.count}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Tempo médio por coluna" icon={<Hourglass className="size-4 text-amber-500" />}>
                {d.timeByColumn.length === 0 ? (
                  <p className="text-sm text-zinc-500">Mova alguns cards entre colunas para medir onde o trabalho demora.</p>
                ) : (
                  <div className="space-y-3">
                    {[...d.timeByColumn]
                      .sort((a, b) => b.avgDays - a.avgDays)
                      .map((t) => (
                        <HBar
                          key={t.columnId}
                          label={t.column}
                          sub={showBoardCol ? t.board : undefined}
                          value={t.avgDays}
                          max={maxTime}
                          display={`${days(t.avgDays)} · ${t.samples} card(s)`}
                          color={t.avgDays === maxTime && d.timeByColumn.length > 1 ? 'bg-amber-500' : 'bg-accent-500'}
                        />
                      ))}
                    <p className="text-xs text-zinc-500">Calculado pelo histórico de movimentações (últimos 120 dias). A barra laranja é o maior gargalo.</p>
                  </div>
                )}
              </Panel>

              <Panel title="Cards por coluna agora" icon={<BarChart3 className="size-4 text-accent-500" />}>
                {d.byColumn.length === 0 ? (
                  <p className="text-sm text-zinc-500">Sem cards.</p>
                ) : (
                  <div className="scrollbar-thin max-h-72 space-y-3 overflow-y-auto pr-1">
                    {d.byColumn.map((c) => (
                      <HBar
                        key={c.columnId}
                        label={c.column}
                        sub={showBoardCol ? c.board : undefined}
                        value={c.count}
                        max={maxCol}
                        display={String(c.count)}
                        color={c.isDone ? 'bg-emerald-500' : 'bg-accent-500'}
                      />
                    ))}
                  </div>
                )}
              </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title={`Parados há ${d.staleDays}+ dias`} icon={<PauseCircle className="size-4 text-orange-500" />} className="lg:col-span-2">
                {d.stale.length === 0 ? (
                  <p className="text-sm text-zinc-500">Nada parado. Tudo andando. ✅</p>
                ) : (
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {d.stale.map((c) => (
                      <li key={c.id}>
                        <Link to={`/boards/${c.boardId}?card=${c.id}`} className="flex items-center gap-3 py-2 hover:opacity-80">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{c.title}</span>
                            <span className="block truncate text-xs text-zinc-500">
                              {c.board} · {c.column}
                            </span>
                          </span>
                          {c.priority !== 'none' && <span className={`rounded px-1.5 py-0.5 text-xs ${PRIORITY_META[c.priority].className}`}>{PRIORITY_META[c.priority].label}</span>}
                          <span className="shrink-0 text-xs text-orange-500 tabular-nums">{c.idleDays} dias</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel title="Quem fez o trabalho (30 dias)" icon={<Sparkles className="size-4 text-accent-500" />}>
                {d.actors.length === 0 ? (
                  <p className="text-sm text-zinc-500">Sem atividade recente.</p>
                ) : (
                  <div className="space-y-3">
                    {d.actors.slice(0, 6).map((a) => (
                      <HBar key={a.actor} label={actorLabel(a.actor)} value={a.count} max={maxActor} display={`${a.count} ações`} color={a.actor === 'user' ? 'bg-sky-500' : 'bg-violet-500'} />
                    ))}
                  </div>
                )}
              </Panel>
            </div>

            <Panel title="Progresso das árvores de planos" icon={<CheckCircle2 className="size-4 text-emerald-500" />}>
              {d.plans.length === 0 ? (
                <p className="text-sm text-zinc-500">Nenhuma árvore{d.board ? ' vinculada a este quadro' : ''} ainda.</p>
              ) : (
                <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
                  {d.plans.map((p) => (
                    <Link key={p.id} to={`/plans/${p.id}`} className="block hover:opacity-80">
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate">{p.name}</span>
                        <span className="shrink-0 text-xs text-zinc-500 tabular-nums">
                          {p.done}/{p.total} · {p.percent}%
                        </span>
                      </div>
                      <div className="flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="bg-emerald-500" style={{ width: `${(p.done / p.total) * 100}%` }} title="Concluídas" />
                        <div className="bg-sky-500" style={{ width: `${(p.doing / p.total) * 100}%` }} title="Em andamento" />
                        <div className="bg-red-500" style={{ width: `${(p.blocked / p.total) * 100}%` }} title="Bloqueadas" />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
