import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { cardComments } from '../schema.js';
import { commentSchema } from '../validation.js';
import { logActivity, type Actor } from './activity.js';
import { getCard } from './cards.js';

export async function listComments(db: Db, cardId: string) {
  return db.select().from(cardComments).where(eq(cardComments.cardId, cardId)).orderBy(asc(cardComments.createdAt));
}

export async function addComment(db: Db, cardId: string, input: { content: string }, actor: Actor = 'user') {
  const { content } = commentSchema.parse(input);
  const card = await getCard(db, cardId);
  const [c] = await db.insert(cardComments).values({ cardId, content, author: actor }).returning();
  await logActivity(db, { boardId: card.boardId, cardId, actor, action: 'card.commented', payload: { title: card.title } });
  return c!;
}

export async function updateComment(db: Db, id: string, input: { content: string }) {
  const { content } = commentSchema.parse(input);
  const [c] = await db.update(cardComments).set({ content }).where(eq(cardComments.id, id)).returning();
  if (!c) throw new NotFoundError('Comentário', id);
  return c;
}

export async function deleteComment(db: Db, id: string) {
  const [c] = await db.delete(cardComments).where(eq(cardComments.id, id)).returning({ id: cardComments.id });
  if (!c) throw new NotFoundError('Comentário', id);
}
