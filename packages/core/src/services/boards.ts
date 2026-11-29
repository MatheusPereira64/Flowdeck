import { and, asc, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { attachments, boards, cardComments, cardDependencies, cardLabels, cards, columns, labels } from '../schema.js';
import { sql } from 'drizzle-orm';
import { openBlockerCounts } from './dependencies.js';
import { createBoardSchema, updateBoardSchema, type CreateBoardInput, type UpdateBoardInput } from '../validation.js';
import { logActivity, type Actor } from './activity.js';

const DEFAULT_COLUMNS = ['Backlog', 'A fazer', 'Em andamento', 'Concluído'];

export async function listBoards(db: Db, opts: { includeArchived?: boolean } = {}) {
  return db
    .select()
    .from(boards)
    .where(opts.includeArchived ? undefined : eq(boards.archived, false))
    .orderBy(asc(boards.position), asc(boards.createdAt));
}

export async function createBoard(db: Db, input: CreateBoardInput, actor: Actor = 'user') {
  const data = createBoardSchema.parse(input);
  return db.transaction(async (tx) => {
    const [{ maxPos } = { maxPos: null }] = await tx.select({ maxPos: max(boards.position) }).from(boards);
    const [board] = await tx
      .insert(boards)
      .values({
        name: data.name,
        description: data.description ?? '',
        color: data.color,
        icon: data.icon,
        background: data.background,
        position: (maxPos ?? 0) + 1024,
      })
      .returning();
    const names = data.columns ?? DEFAULT_COLUMNS;
    if (names.length) {
      await tx.insert(columns).values(
        names.map((name, i) => ({
          boardId: board!.id,
          name,
          position: (i + 1) * 1024,
          // A última coluna é a de concluídos (pode ser alterado depois)
          isDone: i === names.length - 1,
        })),
      );
    }
    await logActivity(tx, { boardId: board!.id, actor, action: 'board.created', payload: { name: board!.name } });
    return board!;
  });
}

export async function getBoardOrThrow(db: Db, id: string) {
  const [board] = await db.select().from(boards).where(eq(boards.id, id));
  if (!board) throw new NotFoundError('Quadro', id);
  return board;
}

/** Quadro completo: colunas ordenadas, cards (não arquivados) ordenados e etiquetas. */
export async function getBoardDetail(db: Db, id: string) {
  const board = await getBoardOrThrow(db, id);
  const [cols, boardCards, boardLabels] = await Promise.all([
    db.select().from(columns).where(eq(columns.boardId, id)).orderBy(asc(columns.position)),
    db
      .select()
      .from(cards)
      .where(eq(cards.boardId, id))
      .orderBy(asc(cards.position)),
    db.select().from(labels).where(eq(labels.boardId, id)).orderBy(asc(labels.name)),
  ]);
  const active = boardCards.filter((c) => !c.archived);
  const links = active.length
    ? await db
        .select()
        .from(cardLabels)
        .where(
          inArray(
            cardLabels.cardId,
            active.map((c) => c.id),
          ),
        )
    : [];
  const activeIds = active.map((c) => c.id);
  const [attCounts, comCounts] = activeIds.length
    ? await Promise.all([
        db.select({ id: attachments.cardId, n: sql<number>`count(*)::int` }).from(attachments).where(inArray(attachments.cardId, activeIds)).groupBy(attachments.cardId),
        db.select({ id: cardComments.cardId, n: sql<number>`count(*)::int` }).from(cardComments).where(inArray(cardComments.cardId, activeIds)).groupBy(cardComments.cardId),
      ])
    : [[], []];
  const attMap = new Map(attCounts.map((r) => [r.id, r.n]));
  const blockers = await openBlockerCounts(db, activeIds);
  const dependencies = activeIds.length
    ? await db
        .select({ cardId: cardDependencies.cardId, blockedById: cardDependencies.blockedById })
        .from(cardDependencies)
        .where(and(inArray(cardDependencies.cardId, activeIds), inArray(cardDependencies.blockedById, activeIds)))
    : [];
  const comMap = new Map(comCounts.map((r) => [r.id, r.n]));
  const labelsByCard = new Map<string, string[]>();
  for (const l of links) {
    const arr = labelsByCard.get(l.cardId) ?? [];
    arr.push(l.labelId);
    labelsByCard.set(l.cardId, arr);
  }
  return {
    ...board,
    labels: boardLabels,
    /** Bloqueios entre cards deste quadro (para a linha do tempo) */
    dependencies,
    columns: cols.map((col) => ({
      ...col,
      cards: active
        .filter((c) => c.columnId === col.id)
        .map((c) => ({ ...c, labelIds: labelsByCard.get(c.id) ?? [], attachmentCount: attMap.get(c.id) ?? 0, commentCount: comMap.get(c.id) ?? 0, blockedBy: blockers.get(c.id) ?? 0 })),
    })),
  };
}

export async function updateBoard(db: Db, id: string, input: UpdateBoardInput, actor: Actor = 'user') {
  const data = updateBoardSchema.parse(input);
  const [board] = await db.update(boards).set(data).where(eq(boards.id, id)).returning();
  if (!board) throw new NotFoundError('Quadro', id);
  await logActivity(db, { boardId: id, actor, action: 'board.updated', payload: data });
  return board;
}

export async function deleteBoard(db: Db, id: string) {
  const [board] = await db.delete(boards).where(eq(boards.id, id)).returning({ id: boards.id });
  if (!board) throw new NotFoundError('Quadro', id);
}
