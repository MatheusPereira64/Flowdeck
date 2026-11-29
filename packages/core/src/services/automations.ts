import { AsyncLocalStorage } from 'node:async_hooks';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db.js';
import { DomainError, NotFoundError } from '../errors.js';
import { automations, columns, labels, type AutomationAction, type AutomationTrigger } from '../schema.js';
import { logActivity, type Actor } from './activity.js';
import { getCard, moveCard, updateCard } from './cards.js';
import { addComment } from './comments.js';

const uuid = z.uuid();
export const automationTriggerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('card_moved'), columnId: uuid }),
  z.object({ type: z.literal('card_created'), columnId: uuid.nullable().optional() }),
  z.object({ type: z.literal('card_completed') }),
  z.object({ type: z.literal('label_added'), labelId: uuid }),
  z.object({ type: z.literal('checklist_completed') }),
]);
export const automationActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('check_checklist') }),
  z.object({ type: z.literal('uncheck_checklist') }),
  z.object({ type: z.literal('complete') }),
  z.object({ type: z.literal('move_to_column'), columnId: uuid }),
  z.object({ type: z.literal('add_label'), labelId: uuid }),
  z.object({ type: z.literal('remove_label'), labelId: uuid }),
  z.object({ type: z.literal('set_priority'), priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']) }),
  z.object({ type: z.literal('set_due'), days: z.number().int().min(0).max(365) }),
  z.object({ type: z.literal('clear_due') }),
  z.object({ type: z.literal('add_comment'), text: z.string().trim().min(1).max(2000) }),
]);
export const createAutomationSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  enabled: z.boolean().optional(),
  trigger: automationTriggerSchema,
  actions: z.array(automationActionSchema).min(1).max(10),
});
export const updateAutomationSchema = createAutomationSchema.partial().extend({ name: z.string().trim().min(1).max(120).optional() });

/** Eventos emitidos pelos serviços de cards depois que a alteração foi gravada. */
export type CardEvent =
  | { type: 'card_moved'; cardId: string; boardId: string; columnId: string }
  | { type: 'card_created'; cardId: string; boardId: string; columnId: string }
  | { type: 'card_completed'; cardId: string; boardId: string }
  | { type: 'label_added'; cardId: string; boardId: string; labelId: string }
  | { type: 'checklist_completed'; cardId: string; boardId: string };

/** Profundidade de encadeamento (uma automação disparando outra). Evita laços infinitos. */
const chain = new AsyncLocalStorage<number>();
export const MAX_AUTOMATION_DEPTH = 3;

async function assertRefs(db: Db, boardId: string, trigger: AutomationTrigger | undefined, actions: AutomationAction[] | undefined) {
  const cols = new Set((await db.select({ id: columns.id }).from(columns).where(eq(columns.boardId, boardId))).map((c) => c.id));
  const labs = new Set((await db.select({ id: labels.id }).from(labels).where(eq(labels.boardId, boardId))).map((l) => l.id));
  const refs = [trigger, ...(actions ?? [])].filter(Boolean) as (AutomationTrigger | AutomationAction)[];
  for (const r of refs) {
    if ('columnId' in r && r.columnId && !cols.has(r.columnId)) throw new DomainError('A coluna escolhida não pertence a este quadro');
    if ('labelId' in r && r.labelId && !labs.has(r.labelId)) throw new DomainError('A etiqueta escolhida não pertence a este quadro');
  }
}

export async function describeAutomation(db: Db, trigger: AutomationTrigger, actions: AutomationAction[]) {
  const [cols, labs] = await Promise.all([db.select({ id: columns.id, name: columns.name }).from(columns), db.select({ id: labels.id, name: labels.name }).from(labels)]);
  const col = (id?: string | null) => cols.find((c) => c.id === id)?.name ?? '?';
  const lab = (id: string) => labs.find((l) => l.id === id)?.name || 'etiqueta';
  const when = {
    card_moved: () => `card entrar em “${col((trigger as { columnId: string }).columnId)}”`,
    card_created: () => ((trigger as { columnId?: string | null }).columnId ? `card for criado em “${col((trigger as { columnId: string }).columnId)}”` : 'card for criado'),
    card_completed: () => 'card for concluído',
    label_added: () => `etiqueta “${lab((trigger as { labelId: string }).labelId)}” for adicionada`,
    checklist_completed: () => 'checklist for todo marcado',
  }[trigger.type]();
  const PRI = { none: 'sem prioridade', low: 'baixa', medium: 'média', high: 'alta', urgent: 'urgente' };
  const then = actions.map((a) => {
    switch (a.type) {
      case 'check_checklist': return 'marcar todo o checklist';
      case 'uncheck_checklist': return 'desmarcar o checklist';
      case 'complete': return 'concluir o card';
      case 'move_to_column': return `mover para “${col(a.columnId)}”`;
      case 'add_label': return `adicionar “${lab(a.labelId)}”`;
      case 'remove_label': return `remover “${lab(a.labelId)}”`;
      case 'set_priority': return `prioridade ${PRI[a.priority]}`;
      case 'set_due': return a.days === 0 ? 'prazo para hoje' : `prazo em ${a.days} dia(s)`;
      case 'clear_due': return 'remover o prazo';
      case 'add_comment': return `comentar “${a.text.slice(0, 40)}”`;
    }
  });
  return `Quando ${when} → ${then.join(', ')}`;
}

export async function listAutomations(db: Db, boardId: string) {
  return db.select().from(automations).where(eq(automations.boardId, boardId)).orderBy(asc(automations.createdAt));
}

export async function createAutomation(db: Db, boardId: string, input: z.input<typeof createAutomationSchema>, actor: Actor = 'user') {
  const data = createAutomationSchema.parse(input);
  await assertRefs(db, boardId, data.trigger, data.actions);
  const name = data.name ?? (await describeAutomation(db, data.trigger, data.actions)).slice(0, 120);
  const [row] = await db.insert(automations).values({ boardId, name, enabled: data.enabled ?? true, trigger: data.trigger, actions: data.actions }).returning();
  await logActivity(db, { boardId, actor, action: 'automation.created', payload: { name } });
  return row!;
}

export async function updateAutomation(db: Db, id: string, input: z.input<typeof updateAutomationSchema>) {
  const data = updateAutomationSchema.parse(input);
  const [cur] = await db.select().from(automations).where(eq(automations.id, id));
  if (!cur) throw new NotFoundError('Automação', id);
  await assertRefs(db, cur.boardId, data.trigger, data.actions);
  const [row] = await db.update(automations).set({ ...data, lastError: data.enabled ? null : cur.lastError }).where(eq(automations.id, id)).returning();
  return row!;
}

export async function deleteAutomation(db: Db, id: string) {
  const [row] = await db.delete(automations).where(eq(automations.id, id)).returning();
  if (!row) throw new NotFoundError('Automação', id);
}

function matches(t: AutomationTrigger, ev: CardEvent) {
  if (t.type !== ev.type) return false;
  if (t.type === 'card_moved') return t.columnId === (ev as { columnId: string }).columnId;
  if (t.type === 'card_created') return !t.columnId || t.columnId === (ev as { columnId: string }).columnId;
  if (t.type === 'label_added') return t.labelId === (ev as { labelId: string }).labelId;
  return true;
}

function dueIn(days: number) {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

async function runAction(db: Db, cardId: string, a: AutomationAction, actor: Actor) {
  const card = await getCard(db, cardId);
  switch (a.type) {
    case 'check_checklist':
    case 'uncheck_checklist':
      if (card.checklist.length) await updateCard(db, cardId, { checklist: card.checklist.map((i) => ({ ...i, done: a.type === 'check_checklist' })) }, actor);
      return;
    case 'complete': {
      const [done] = await db
        .select({ id: columns.id })
        .from(columns)
        .where(and(eq(columns.boardId, card.boardId), eq(columns.isDone, true)))
        .orderBy(asc(columns.position))
        .limit(1);
      if (done && done.id !== card.columnId) await moveCard(db, cardId, { columnId: done.id, index: 0 }, actor);
      return;
    }
    case 'move_to_column':
      if (a.columnId !== card.columnId) await moveCard(db, cardId, { columnId: a.columnId, index: 0 }, actor);
      return;
    case 'add_label':
      if (!card.labelIds.includes(a.labelId)) await updateCard(db, cardId, { labelIds: [...card.labelIds, a.labelId] }, actor);
      return;
    case 'remove_label':
      if (card.labelIds.includes(a.labelId)) await updateCard(db, cardId, { labelIds: card.labelIds.filter((l) => l !== a.labelId) }, actor);
      return;
    case 'set_priority':
      if (card.priority !== a.priority) await updateCard(db, cardId, { priority: a.priority }, actor);
      return;
    case 'set_due':
      await updateCard(db, cardId, { dueDate: dueIn(a.days).toISOString() }, actor);
      return;
    case 'clear_due':
      if (card.dueDate) await updateCard(db, cardId, { dueDate: null }, actor);
      return;
    case 'add_comment':
      await addComment(db, cardId, { content: a.text }, actor);
      return;
  }
}

/**
 * Executa as automações que casam com os eventos. Nunca lança: uma regra com erro
 * fica marcada (lastError) e não atrapalha a ação original do usuário/agente.
 */
export async function dispatchCardEvents(db: Db, events: CardEvent[]) {
  const depth = chain.getStore() ?? 0;
  if (!events.length || depth >= MAX_AUTOMATION_DEPTH) return;
  try {
    const boardIds = [...new Set(events.map((e) => e.boardId))];
    for (const boardId of boardIds) {
      const rules = await db
        .select()
        .from(automations)
        .where(and(eq(automations.boardId, boardId), eq(automations.enabled, true)))
        .orderBy(asc(automations.createdAt));
      if (!rules.length) continue;
      for (const ev of events.filter((e) => e.boardId === boardId)) {
        for (const rule of rules.filter((r) => matches(r.trigger, ev))) {
          const actor = `automation:${rule.name}`.slice(0, 120);
          try {
            await chain.run(depth + 1, async () => {
              for (const action of rule.actions) await runAction(db, ev.cardId, action, actor);
            });
            await db
              .update(automations)
              .set({ runCount: sql`${automations.runCount} + 1`, lastRunAt: new Date(), lastError: null })
              .where(eq(automations.id, rule.id));
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            await db.update(automations).set({ lastRunAt: new Date(), lastError: msg.slice(0, 500) }).where(eq(automations.id, rule.id));
          }
        }
      }
    }
  } catch (err) {
    console.error('[automations] falha ao processar eventos', err);
  }
}
