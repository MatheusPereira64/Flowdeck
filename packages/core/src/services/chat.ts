import { asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { chatConversations, chatMessages, type ToolCallLog } from '../schema.js';
import { createConversationSchema, updateConversationSchema } from '../validation.js';

export async function listConversations(db: Db) {
  return db.select().from(chatConversations).orderBy(desc(chatConversations.updatedAt)).limit(100);
}

export async function createConversation(db: Db, input: { title?: string; agentId?: string | null } = {}) {
  const data = createConversationSchema.parse(input);
  const [c] = await db.insert(chatConversations).values(data).returning();
  return c!;
}

export async function getConversation(db: Db, id: string) {
  const [c] = await db.select().from(chatConversations).where(eq(chatConversations.id, id));
  if (!c) throw new NotFoundError('Conversa', id);
  const messages = await db.select().from(chatMessages).where(eq(chatMessages.conversationId, id)).orderBy(asc(chatMessages.createdAt));
  return { ...c, messages };
}

export async function updateConversation(db: Db, id: string, input: { title?: string; agentId?: string | null }) {
  const data = updateConversationSchema.parse(input);
  const [c] = await db.update(chatConversations).set(data).where(eq(chatConversations.id, id)).returning();
  if (!c) throw new NotFoundError('Conversa', id);
  return c;
}

export async function deleteConversation(db: Db, id: string) {
  const [c] = await db.delete(chatConversations).where(eq(chatConversations.id, id)).returning({ id: chatConversations.id });
  if (!c) throw new NotFoundError('Conversa', id);
}

export async function addChatMessage(
  db: Db,
  conversationId: string,
  msg: { role: 'user' | 'assistant'; content: string; toolCalls?: ToolCallLog[] },
) {
  const [m] = await db
    .insert(chatMessages)
    .values({ conversationId, role: msg.role, content: msg.content, toolCalls: msg.toolCalls ?? [] })
    .returning();
  await db.update(chatConversations).set({ updatedAt: new Date() }).where(eq(chatConversations.id, conversationId));
  return m!;
}
