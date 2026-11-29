import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { Db } from '../db.js';
import { DomainError, NotFoundError } from '../errors.js';
import { boards, cardDependencies, cards, columns } from '../schema.js';
import { logActivity, type Actor } from './activity.js';
import { createCard, getCard, updateCard } from './cards.js';

export type CardRef = { id: string; title: string; done: boolean; boardId: string; boardName: string; columnName: string };

async function refs(db: Db, ids: string[]): Promise<CardRef[]> {
  if (!ids.length) return [];
  const rows = await db
    .select({ id: cards.id, title: cards.title, completedAt: cards.completedAt, boardId: cards.boardId, boardName: boards.name, columnName: columns.name, isDone: columns.isDone })
    .from(cards)
    .innerJoin(columns, eq(columns.id, cards.columnId))
    .innerJoin(boards, eq(boards.id, cards.boardId))
    .where(inArray(cards.id, ids));
  return rows.map((r) => ({ id: r.id, title: r.title, done: !!r.completedAt || r.isDone, boardId: r.boardId, boardName: r.boardName, columnName: r.columnName }));
}

/** Bloqueios, o que este card bloqueia, card pai e subtarefas. */
export async function getCardRelations(db: Db, cardId: string) {
  const card = await getCard(db, cardId);
  const [blockedByRows, blockingRows, subRows] = await Promise.all([
    db.select({ id: cardDependencies.blockedById }).from(cardDependencies).where(eq(cardDependencies.cardId, cardId)),
    db.select({ id: cardDependencies.cardId }).from(cardDependencies).where(eq(cardDependencies.blockedById, cardId)),
    db.select({ id: cards.id }).from(cards).where(eq(cards.parentCardId, cardId)).orderBy(asc(cards.createdAt)),
  ]);
  const [blockedBy, blocking, subtasks, parent] = await Promise.all([
    refs(db, blockedByRows.map((r) => r.id)),
    refs(db, blockingRows.map((r) => r.id)),
    refs(db, subRows.map((r) => r.id)),
    card.parentCardId ? refs(db, [card.parentCardId]).then((r) => r[0] ?? null) : null,
  ]);
  return { blockedBy, blocking, subtasks, parent, isBlocked: blockedBy.some((b) => !b.done) };
}

/** true se `from` já depende (direta ou indiretamente) de `to`. */
async function reaches(db: Db, from: string, to: string) {
  const seen = new Set<string>();
  let frontier = [from];
  while (frontier.length && seen.size < 2000) {
    if (frontier.includes(to)) return true;
    frontier.forEach((f) => seen.add(f));
    const rows = await db.select({ id: cardDependencies.blockedById }).from(cardDependencies).where(inArray(cardDependencies.cardId, frontier));
    frontier = [...new Set(rows.map((r) => r.id))].filter((id) => !seen.has(id));
  }
  return false;
}

export async function addDependency(db: Db, cardId: string, blockedById: string, actor: Actor = 'user') {
  if (cardId === blockedById) throw new DomainError('Um card não pode bloquear a si mesmo');
  const [card, blocker] = await Promise.all([getCard(db, cardId), getCard(db, blockedById)]);
  // Se o bloqueador já depende deste card, criaríamos um ciclo (A espera B, B espera A)
  if (await reaches(db, blockedById, cardId)) throw new DomainError(`“${blocker.title}” já depende de “${card.title}”: isso criaria um ciclo`);
  await db.insert(cardDependencies).values({ cardId, blockedById }).onConflictDoNothing();
  await logActivity(db, { boardId: card.boardId, cardId, actor, action: 'card.blocked', payload: { title: card.title, by: blocker.title } });
  return getCardRelations(db, cardId);
}

export async function removeDependency(db: Db, cardId: string, blockedById: string, actor: Actor = 'user') {
  const [row] = await db
    .delete(cardDependencies)
    .where(and(eq(cardDependencies.cardId, cardId), eq(cardDependencies.blockedById, blockedById)))
    .returning();
  if (!row) throw new NotFoundError('Dependência', `${cardId}→${blockedById}`);
  const card = await getCard(db, cardId);
  await logActivity(db, { boardId: card.boardId, cardId, actor, action: 'card.unblocked', payload: { title: card.title } });
  return getCardRelations(db, cardId);
}

/** Quantos bloqueadores ainda abertos cada card tem (para o ícone 🔒 no quadro). */
export async function openBlockerCounts(db: Db, cardIds: string[]) {
  if (!cardIds.length) return new Map<string, number>();
  const rows = await db
    .select({ cardId: cardDependencies.cardId, blockerDone: cards.completedAt, isDone: columns.isDone })
    .from(cardDependencies)
    .innerJoin(cards, eq(cards.id, cardDependencies.blockedById))
    .innerJoin(columns, eq(columns.id, cards.columnId))
    .where(inArray(cardDependencies.cardId, cardIds));
  const map = new Map<string, number>();
  for (const r of rows) if (!r.blockerDone && !r.isDone) map.set(r.cardId, (map.get(r.cardId) ?? 0) + 1);
  return map;
}

/**
 * Transforma um item de checklist em card (subtarefa): mesmo quadro, coluna escolhida
 * ou a primeira não concluída. O item passa a apontar para o card e é marcado quando ele for concluído.
 */
export async function convertChecklistItem(db: Db, cardId: string, itemRef: string, opts: { columnId?: string } = {}, actor: Actor = 'user') {
  const parent = await getCard(db, cardId);
  const item = parent.checklist.find((i) => i.id === itemRef) ?? parent.checklist.find((i) => i.text.trim().toLowerCase() === itemRef.trim().toLowerCase());
  if (!item) throw new NotFoundError('Item do checklist', itemRef);
  if (item.cardId) throw new DomainError('Este item já virou um card');
  let columnId = opts.columnId;
  if (!columnId) {
    const [first] = await db
      .select({ id: columns.id })
      .from(columns)
      .where(and(eq(columns.boardId, parent.boardId), or(eq(columns.isDone, false), isNull(columns.isDone))))
      .orderBy(asc(columns.position))
      .limit(1);
    columnId = first?.id ?? parent.columnId;
  }
  const child = await createCard(db, columnId, { title: item.text.trim() || 'Subtarefa', dueDate: parent.dueDate?.toISOString() ?? null, priority: parent.priority }, actor);
  await db.update(cards).set({ parentCardId: parent.id }).where(eq(cards.id, child.id));
  // Item de checklist e subtarefa concluídos: o item já nasce marcado se o card cair numa coluna concluída
  await updateCard(db, parent.id, { checklist: parent.checklist.map((i) => (i.id === item.id ? { ...i, cardId: child.id, done: i.done || !!child.completedAt } : i)) }, actor);
  return { ...child, parentCardId: parent.id };
}

/** Subtarefa concluída/reaberta → marca/desmarca o item correspondente no card pai. */
export async function syncParentChecklist(db: Db, childId: string, done: boolean, actor: Actor) {
  const [child] = await db.select({ parentCardId: cards.parentCardId }).from(cards).where(eq(cards.id, childId));
  if (!child?.parentCardId) return;
  const [parent] = await db.select({ checklist: cards.checklist }).from(cards).where(eq(cards.id, child.parentCardId));
  if (!parent || !parent.checklist.some((i) => i.cardId === childId && i.done !== done)) return;
  await updateCard(db, child.parentCardId, { checklist: parent.checklist.map((i) => (i.cardId === childId ? { ...i, done } : i)) }, actor);
}
