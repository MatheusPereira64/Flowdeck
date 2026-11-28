import { and, asc, eq, gte, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../db.js';
import { boards, cardLabels, cards, columns, labels } from '../schema.js';
import { getBoardDetail } from './boards.js';
import { getCard, moveCard } from './cards.js';
import type { Actor } from './activity.js';

const IN_PROGRESS_RE = /andamento|fazendo|progresso|doing|progress|revis/i;

function dayBounds(now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const weekEnd = new Date(start);
  weekEnd.setDate(weekEnd.getDate() + 8);
  return { start, end, weekEnd };
}

/**
 * "Meu dia": visão de todos os quadros (horário local do servidor — o app roda na sua máquina).
 * - overdue: prazo antes de hoje · today: prazo hoje · inProgress: já começou ou está numa coluna "em andamento"
 * - upcoming: prazo nos próximos 7 dias · doneToday: concluídos hoje
 */
export async function getMyDay(db: Db, now = new Date()) {
  const { start, end, weekEnd } = dayBounds(now);
  const rows = await db
    .select({ card: cards, columnName: columns.name, columnIsDone: columns.isDone, boardName: boards.name, boardColor: boards.color })
    .from(cards)
    .innerJoin(columns, eq(columns.id, cards.columnId))
    .innerJoin(boards, eq(boards.id, cards.boardId))
    .where(
      and(
        eq(cards.archived, false),
        eq(boards.archived, false),
        or(
          // abertos com prazo até o fim da próxima semana (inclui atrasados)
          and(isNull(cards.completedAt), isNotNull(cards.dueDate), lt(cards.dueDate, weekEnd)),
          // abertos que já começaram
          and(isNull(cards.completedAt), isNotNull(cards.startDate), lte(cards.startDate, end)),
          // abertos em colunas de andamento
          and(isNull(cards.completedAt), sql`${columns.name} ~* ${IN_PROGRESS_RE.source}`),
          // concluídos hoje
          and(isNotNull(cards.completedAt), gte(cards.completedAt, start)),
        ),
      ),
    )
    .orderBy(asc(cards.dueDate), asc(cards.position));

  const ids = rows.map((r) => r.card.id);
  const labelRows = ids.length
    ? await db
        .select({ cardId: cardLabels.cardId, name: labels.name, color: labels.color })
        .from(cardLabels)
        .innerJoin(labels, eq(labels.id, cardLabels.labelId))
        .where(sql`${cardLabels.cardId} in ${ids}`)
    : [];
  const labelsByCard = new Map<string, { name: string; color: string }[]>();
  for (const l of labelRows) labelsByCard.set(l.cardId, [...(labelsByCard.get(l.cardId) ?? []), { name: l.name, color: l.color }]);

  type Item = (typeof rows)[number]['card'] & { columnName: string; boardName: string; boardColor: string; labels: { name: string; color: string }[] };
  const groups = { overdue: [] as Item[], today: [] as Item[], inProgress: [] as Item[], upcoming: [] as Item[], doneToday: [] as Item[] };
  for (const r of rows) {
    const item: Item = { ...r.card, columnName: r.columnName, boardName: r.boardName, boardColor: r.boardColor, labels: labelsByCard.get(r.card.id) ?? [] };
    const due = r.card.dueDate;
    if (r.card.completedAt) groups.doneToday.push(item);
    else if (due && due < start) groups.overdue.push(item);
    else if (due && due < end) groups.today.push(item);
    else if ((r.card.startDate && r.card.startDate < end) || IN_PROGRESS_RE.test(r.columnName)) groups.inProgress.push(item);
    else if (due) groups.upcoming.push(item);
  }
  const planned = groups.overdue.length + groups.today.length + groups.doneToday.length;
  return { date: start.toISOString(), ...groups, stats: { planned, done: groups.doneToday.length } };
}

/** Conclui um card movendo-o para a coluna de concluídos do quadro. */
export async function completeCard(db: Db, cardId: string, actor: Actor = 'user') {
  const card = await getCard(db, cardId);
  const board = await getBoardDetail(db, card.boardId);
  const done = board.columns.find((c) => c.isDone) ?? board.columns.at(-1);
  if (!done) throw new Error('Quadro sem colunas');
  return moveCard(db, cardId, { columnId: done.id, index: 0 }, actor);
}
