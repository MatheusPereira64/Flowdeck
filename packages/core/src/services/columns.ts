import { and, asc, eq, ne } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { evenPositions, positionAt } from '../position.js';
import { columns } from '../schema.js';
import {
  createColumnSchema,
  moveColumnSchema,
  updateColumnSchema,
  type CreateColumnInput,
  type UpdateColumnInput,
} from '../validation.js';
import { logActivity, type Actor } from './activity.js';
import { getBoardOrThrow } from './boards.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function siblingPositions(tx: Tx, boardId: string, excludeId?: string) {
  const rows = await tx
    .select({ id: columns.id, position: columns.position })
    .from(columns)
    .where(excludeId ? and(eq(columns.boardId, boardId), ne(columns.id, excludeId)) : eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));
  return rows;
}

async function resolvePosition(tx: Tx, boardId: string, index: number | undefined, excludeId?: string) {
  const rows = await siblingPositions(tx, boardId, excludeId);
  const pos = positionAt(
    rows.map((r) => r.position),
    index,
  );
  if (pos !== null) return pos;
  // Renumera e tenta de novo
  const fresh = evenPositions(rows.length);
  for (const [i, r] of rows.entries()) {
    await tx.update(columns).set({ position: fresh[i]! }).where(eq(columns.id, r.id));
  }
  return positionAt(fresh, index)!;
}

export async function getColumnOrThrow(db: Db | Tx, id: string) {
  const [col] = await db.select().from(columns).where(eq(columns.id, id));
  if (!col) throw new NotFoundError('Coluna', id);
  return col;
}

export async function createColumn(db: Db, boardId: string, input: CreateColumnInput, actor: Actor = 'user') {
  const data = createColumnSchema.parse(input);
  await getBoardOrThrow(db, boardId);
  return db.transaction(async (tx) => {
    const position = await resolvePosition(tx, boardId, data.index);
    const [col] = await tx
      .insert(columns)
      .values({
        boardId,
        name: data.name,
        color: data.color,
        wipLimit: data.wipLimit ?? null,
        isDone: data.isDone ?? false,
        position,
      })
      .returning();
    await logActivity(tx, { boardId, actor, action: 'column.created', payload: { name: col!.name } });
    return col!;
  });
}

export async function updateColumn(db: Db, id: string, input: UpdateColumnInput, actor: Actor = 'user') {
  const data = updateColumnSchema.parse(input);
  const [col] = await db.update(columns).set(data).where(eq(columns.id, id)).returning();
  if (!col) throw new NotFoundError('Coluna', id);
  await logActivity(db, { boardId: col.boardId, actor, action: 'column.updated', payload: data });
  return col;
}

export async function moveColumn(db: Db, id: string, input: { index: number }, actor: Actor = 'user') {
  const { index } = moveColumnSchema.parse(input);
  return db.transaction(async (tx) => {
    const col = await getColumnOrThrow(tx, id);
    const position = await resolvePosition(tx, col.boardId, index, id);
    const [updated] = await tx.update(columns).set({ position }).where(eq(columns.id, id)).returning();
    await logActivity(tx, { boardId: col.boardId, actor, action: 'column.moved', payload: { index } });
    return updated!;
  });
}

export async function deleteColumn(db: Db, id: string, actor: Actor = 'user') {
  const [col] = await db.delete(columns).where(eq(columns.id, id)).returning();
  if (!col) throw new NotFoundError('Coluna', id);
  await logActivity(db, { boardId: col.boardId, actor, action: 'column.deleted', payload: { name: col.name } });
}
