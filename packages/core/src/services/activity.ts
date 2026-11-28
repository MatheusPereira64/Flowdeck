import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { activity } from '../schema.js';

export type Actor = string; // 'user' | 'agent' | 'agent:<nome>'

type Executor = Pick<Db, 'insert'>;

export async function logActivity(
  db: Executor,
  entry: { boardId?: string | null; cardId?: string | null; actor: Actor; action: string; payload?: Record<string, unknown> },
): Promise<void> {
  await db.insert(activity).values({
    boardId: entry.boardId ?? null,
    cardId: entry.cardId ?? null,
    actor: entry.actor,
    action: entry.action,
    payload: entry.payload ?? {},
  });
}

export async function listActivity(db: Db, opts: { boardId?: string; cardId?: string; limit?: number } = {}) {
  const conds = [];
  if (opts.boardId) conds.push(eq(activity.boardId, opts.boardId));
  if (opts.cardId) conds.push(eq(activity.cardId, opts.cardId));
  return db
    .select()
    .from(activity)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(activity.createdAt))
    .limit(Math.min(opts.limit ?? 50, 500));
}
