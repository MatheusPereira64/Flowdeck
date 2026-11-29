import { and, asc, eq, gte } from 'drizzle-orm';
import type { Db } from '../db.js';
import { activity, boards, cards, columns, planTrees } from '../schema.js';

const DAY = 86_400_000;

/** Segunda-feira 00:00 (horário local do servidor) da semana de `d`. */
function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

export type DashboardOptions = { boardId?: string | null; weeks?: number; staleDays?: number; now?: Date };

/**
 * Métricas para o painel (todos os quadros ou um só):
 * resumo, concluídos x criados por semana, tempo médio por coluna (a partir do histórico de movimentações),
 * cards parados, distribuição por coluna/prioridade, progresso das árvores e quem está fazendo o trabalho.
 */
export async function getDashboard(db: Db, opts: DashboardOptions = {}) {
  const now = opts.now ?? new Date();
  const weeks = Math.min(Math.max(opts.weeks ?? 8, 2), 26);
  const staleDays = Math.min(Math.max(opts.staleDays ?? 7, 1), 90);
  const boardId = opts.boardId ?? null;
  const firstWeek = weekStart(new Date(now.getTime() - (weeks - 1) * 7 * DAY));

  const boardRows = await db.select({ id: boards.id, name: boards.name, color: boards.color }).from(boards).orderBy(asc(boards.position));
  const boardMap = new Map(boardRows.map((b) => [b.id, b]));
  const cols = await db
    .select({ id: columns.id, name: columns.name, boardId: columns.boardId, isDone: columns.isDone, position: columns.position })
    .from(columns)
    .where(boardId ? eq(columns.boardId, boardId) : undefined)
    .orderBy(asc(columns.position));
  const colMap = new Map(cols.map((c) => [c.id, c]));

  const all = await db
    .select({
      id: cards.id,
      title: cards.title,
      boardId: cards.boardId,
      columnId: cards.columnId,
      priority: cards.priority,
      dueDate: cards.dueDate,
      completedAt: cards.completedAt,
      createdAt: cards.createdAt,
      updatedAt: cards.updatedAt,
    })
    .from(cards)
    .where(and(eq(cards.archived, false), boardId ? eq(cards.boardId, boardId) : undefined));

  const isDone = (c: (typeof all)[number]) => !!c.completedAt || !!colMap.get(c.columnId)?.isDone;
  const open = all.filter((c) => !isDone(c));
  const thisWeek = weekStart(now);

  // Concluídos x criados por semana
  const perWeek = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(firstWeek.getTime() + i * 7 * DAY);
    return { week: start.toISOString().slice(0, 10), start, completed: 0, created: 0 };
  });
  const bucket = (d: Date | null) => {
    if (!d) return null;
    const idx = Math.floor((weekStart(d).getTime() - firstWeek.getTime()) / (7 * DAY) + 0.01);
    return perWeek[idx] ?? null;
  };
  for (const c of all) {
    const bc = bucket(c.completedAt ? new Date(c.completedAt) : null);
    if (bc) bc.completed++;
    const bn = bucket(new Date(c.createdAt));
    if (bn) bn.created++;
  }

  // Últimas atividades (para tempo por coluna, "parado desde" e atores)
  const since = new Date(now.getTime() - 120 * DAY);
  const acts = await db
    .select({ cardId: activity.cardId, action: activity.action, actor: activity.actor, payload: activity.payload, createdAt: activity.createdAt })
    .from(activity)
    .where(and(gte(activity.createdAt, since), boardId ? eq(activity.boardId, boardId) : undefined))
    .orderBy(asc(activity.createdAt));

  // Tempo por coluna: cada card entra numa coluna (criação ou movimento) e sai no próximo movimento.
  const cardIds = new Set(all.map((c) => c.id));
  const moves = new Map<string, { at: number; from: string; to: string }[]>();
  const lastTouch = new Map<string, number>();
  for (const a of acts) {
    if (!a.cardId) continue;
    lastTouch.set(a.cardId, new Date(a.createdAt).getTime());
    if (a.action === 'card.moved' || a.action === 'card.moved_in' || a.action === 'card.moved_out') {
      const p = a.payload as { from?: string; to?: string };
      if (!p.from || !p.to) continue;
      const list = moves.get(a.cardId) ?? [];
      // moved_out/moved_in do mesmo movimento chegam juntos: evita contar duas vezes
      if (!list.some((m) => m.from === p.from && m.to === p.to && Math.abs(m.at - new Date(a.createdAt).getTime()) < 5000)) {
        list.push({ at: new Date(a.createdAt).getTime(), from: p.from, to: p.to });
      }
      moves.set(a.cardId, list);
    }
  }
  const time = new Map<string, { total: number; n: number; current: number }>();
  const add = (colId: string, ms: number, current: boolean) => {
    if (!colMap.has(colId) || ms < 0) return;
    const t = time.get(colId) ?? { total: 0, n: 0, current: 0 };
    t.total += ms;
    t.n++;
    if (current) t.current++;
    time.set(colId, t);
  };
  for (const c of all) {
    if (!cardIds.has(c.id)) continue;
    const list = moves.get(c.id) ?? [];
    let enteredAt = new Date(c.createdAt).getTime();
    let col = list[0]?.from ?? c.columnId;
    for (const m of list) {
      add(col, m.at - enteredAt, false);
      enteredAt = m.at;
      col = m.to;
    }
    // Ainda está na coluna: conta o tempo até agora (cards concluídos param no momento da conclusão)
    const end = c.completedAt ? new Date(c.completedAt).getTime() : now.getTime();
    if (!colMap.get(col)?.isDone) add(col, Math.max(end - enteredAt, 0), !isDone(c));
  }
  const timeByColumn = cols
    .filter((c) => !c.isDone)
    .map((c) => {
      const t = time.get(c.id);
      return {
        columnId: c.id,
        column: c.name,
        board: boardMap.get(c.boardId)?.name ?? '',
        avgDays: t && t.n ? +(t.total / t.n / DAY).toFixed(1) : 0,
        samples: t?.n ?? 0,
      };
    })
    .filter((c) => c.samples > 0);

  // Cards parados: abertos e sem nenhuma alteração há `staleDays` dias
  const stale = open
    .map((c) => {
      const touched = Math.max(new Date(c.updatedAt).getTime(), lastTouch.get(c.id) ?? 0);
      return { c, idleDays: Math.floor((now.getTime() - touched) / DAY) };
    })
    .filter((x) => x.idleDays >= staleDays)
    .sort((a, b) => b.idleDays - a.idleDays)
    .slice(0, 12)
    .map(({ c, idleDays }) => ({
      id: c.id,
      title: c.title,
      board: boardMap.get(c.boardId)?.name ?? '',
      boardId: c.boardId,
      column: colMap.get(c.columnId)?.name ?? '',
      priority: c.priority,
      idleDays,
    }));

  const byColumn = cols.map((col) => ({
    columnId: col.id,
    column: col.name,
    board: boardMap.get(col.boardId)?.name ?? '',
    isDone: col.isDone,
    count: all.filter((c) => c.columnId === col.id && (col.isDone || !c.completedAt)).length,
  }));
  const byPriority = (['urgent', 'high', 'medium', 'low', 'none'] as const).map((p) => ({ priority: p, count: open.filter((c) => c.priority === p).length }));

  // Progresso das árvores de planos
  const trees = await db
    .select({ id: planTrees.id, name: planTrees.name, boardId: planTrees.boardId, nodes: planTrees.nodes })
    .from(planTrees)
    .where(boardId ? eq(planTrees.boardId, boardId) : undefined);
  const plans = trees
    .map((t) => {
      const count = (s: string) => t.nodes.filter((n) => n.data.status === s).length;
      const total = t.nodes.length;
      return { id: t.id, name: t.name, total, done: count('done'), doing: count('doing'), blocked: count('blocked'), percent: total ? Math.round((count('done') / total) * 100) : 0 };
    })
    .filter((p) => p.total > 0)
    .sort((a, b) => b.percent - a.percent);

  // Quem fez o quê nos últimos 30 dias
  const monthAgo = now.getTime() - 30 * DAY;
  const actorCount = new Map<string, number>();
  for (const a of acts) {
    if (new Date(a.createdAt).getTime() < monthAgo) continue;
    const who = a.actor.startsWith('automation:') ? 'automation:*' : a.actor;
    actorCount.set(who, (actorCount.get(who) ?? 0) + 1);
  }
  const actors = [...actorCount.entries()].map(([actor, count]) => ({ actor, count })).sort((a, b) => b.count - a.count);

  const in7 = now.getTime() + 7 * DAY;
  const summary = {
    open: open.length,
    doneThisWeek: all.filter((c) => c.completedAt && new Date(c.completedAt) >= thisWeek).length,
    createdThisWeek: all.filter((c) => new Date(c.createdAt) >= thisWeek).length,
    overdue: open.filter((c) => c.dueDate && new Date(c.dueDate).getTime() < now.getTime()).length,
    dueNext7: open.filter((c) => c.dueDate && new Date(c.dueDate).getTime() >= now.getTime() && new Date(c.dueDate).getTime() <= in7).length,
    stale: open.filter((c) => {
      const touched = Math.max(new Date(c.updatedAt).getTime(), lastTouch.get(c.id) ?? 0);
      return now.getTime() - touched >= staleDays * DAY;
    }).length,
    avgCompletedPerWeek: +(perWeek.slice(0, -1).reduce((s, w) => s + w.completed, 0) / Math.max(weeks - 1, 1)).toFixed(1),
  };

  return {
    board: boardId ? (boardMap.get(boardId) ?? null) : null,
    weeks,
    staleDays,
    summary,
    perWeek: perWeek.map(({ week, completed, created }) => ({ week, completed, created })),
    timeByColumn,
    byColumn: boardId ? byColumn : byColumn.filter((c) => c.count > 0),
    byPriority,
    stale,
    plans,
    actors,
  };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
