import { asc, desc, eq, ne } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { agents } from '../schema.js';
import { agentInputSchema, agentUpdateSchema } from '../validation.js';
import type { z } from 'zod';

export const DEFAULT_AGENT = {
  name: 'Assistente Flowdeck',
  description: 'Organiza quadros, prazos, árvores de planos e desenhos.',
  emoji: '🧭',
  color: '#6366f1',
  instructions: '',
  isDefault: true,
};

/** Lista os agentes; cria o agente padrão na primeira vez. */
export async function listAgents(db: Db) {
  const rows = await db.select().from(agents).orderBy(desc(agents.isDefault), asc(agents.createdAt));
  if (rows.length) return rows;
  const [created] = await db.insert(agents).values(DEFAULT_AGENT).returning();
  return [created!];
}

export async function getAgent(db: Db, id: string) {
  const [a] = await db.select().from(agents).where(eq(agents.id, id));
  if (!a) throw new NotFoundError('Agente', id);
  return a;
}

export async function getDefaultAgent(db: Db) {
  const all = await listAgents(db);
  return all.find((a) => a.isDefault) ?? all[0]!;
}

async function clearOtherDefaults(db: Db, keepId: string) {
  await db.update(agents).set({ isDefault: false }).where(ne(agents.id, keepId));
}

export async function createAgent(db: Db, input: z.input<typeof agentInputSchema>) {
  const data = agentInputSchema.parse(input);
  const [a] = await db.insert(agents).values(data).returning();
  if (a!.isDefault) await clearOtherDefaults(db, a!.id);
  return a!;
}

export async function updateAgent(db: Db, id: string, input: z.input<typeof agentUpdateSchema>) {
  const data = agentUpdateSchema.parse(input);
  const [a] = await db.update(agents).set(data).where(eq(agents.id, id)).returning();
  if (!a) throw new NotFoundError('Agente', id);
  if (data.isDefault) await clearOtherDefaults(db, id);
  return a;
}

export async function deleteAgent(db: Db, id: string) {
  const [a] = await db.delete(agents).where(eq(agents.id, id)).returning();
  if (!a) throw new NotFoundError('Agente', id);
  // Garante que sempre exista um padrão
  const rest = await listAgents(db);
  if (a.isDefault && rest.length && !rest.some((r) => r.isDefault)) await updateAgent(db, rest[0]!.id, { isDefault: true });
}
