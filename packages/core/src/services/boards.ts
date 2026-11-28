import { asc, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { boards, cardLabels, cards, columns, labels } from '../schema.js';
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
  const labelsByCard = new Map<string, string[]>();
  for (const l of links) {
    const arr = labelsByCard.get(l.cardId) ?? [];
    arr.push(l.labelId);
    labelsByCard.set(l.cardId, arr);
  }
  return {
    ...board,
    labels: boardLabels,
    columns: cols.map((col) => ({
      ...col,
      cards: active
        .filter((c) => c.columnId === col.id)
        .map((c) => ({ ...c, labelIds: labelsByCard.get(c.id) ?? [] })),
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
