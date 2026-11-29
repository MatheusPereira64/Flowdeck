import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { DomainError, NotFoundError } from '../errors.js';
import { pendingActions, type ActionStatus, type ConfirmMode } from '../schema.js';
import { agentToolMap } from '../agent/tools.js';

/** Ferramentas que só leem dados (nunca pedem confirmação). */
export const READ_ONLY_TOOLS = new Set([
  'global_search',
  'get_dashboard',
  'list_automations',
  'read_attachment',
  'list_boards',
  'get_board',
  'get_card',
  'search_cards',
  'upcoming_deadlines',
  'get_my_day',
  'recent_activity',
  'list_plan_trees',
  'get_plan_tree',
  'list_drawings',
  'list_documents',
  'read_document',
]);

export function needsConfirmation(tool: string, mode: ConfirmMode): boolean {
  if (mode === 'never' || READ_ONLY_TOOLS.has(tool)) return false;
  if (mode === 'writes') return true;
  return !!agentToolMap.get(tool)?.destructive;
}

export async function createPendingAction(db: Db, input: { conversationId: string; tool: string; args: Record<string, unknown>; actor: string }) {
  const [a] = await db.insert(pendingActions).values(input).returning();
  return a!;
}

export async function listPendingActions(db: Db, conversationId: string) {
  return db.select().from(pendingActions).where(eq(pendingActions.conversationId, conversationId)).orderBy(asc(pendingActions.createdAt));
}

export async function getPendingAction(db: Db, id: string) {
  const [a] = await db.select().from(pendingActions).where(eq(pendingActions.id, id));
  if (!a) throw new NotFoundError('Ação', id);
  return a;
}

/** Confirma (executa a ferramenta) ou recusa. Só ações ainda pendentes. */
export async function resolvePendingAction(db: Db, id: string, decision: 'confirm' | 'reject') {
  const action = await getPendingAction(db, id);
  if (action.status !== 'pending') throw new DomainError('Esta ação já foi resolvida');
  // Marca primeiro (evita executar duas vezes com cliques repetidos)
  const [claimed] = await db
    .update(pendingActions)
    .set({ status: decision === 'confirm' ? 'confirmed' : 'rejected' })
    .where(and(eq(pendingActions.id, id), eq(pendingActions.status, 'pending')))
    .returning();
  if (!claimed) throw new DomainError('Esta ação já foi resolvida');
  if (decision === 'reject') return claimed;

  const tool = agentToolMap.get(action.tool);
  let status: ActionStatus = 'confirmed';
  let result: string;
  try {
    if (!tool) throw new Error(`Ferramenta desconhecida: ${action.tool}`);
    const out = await tool.run(action.args, { db, actor: action.actor });
    const json = JSON.stringify(out ?? null);
    result = json.length > 500 ? `${json.slice(0, 500)}…` : json;
  } catch (err) {
    status = 'failed';
    result = err instanceof Error ? err.message : String(err);
  }
  const [done] = await db.update(pendingActions).set({ status, result }).where(eq(pendingActions.id, id)).returning();
  return done!;
}
