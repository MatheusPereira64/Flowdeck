import { and, asc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, type SQL } from 'drizzle-orm';
import type { Db } from '../db.js';
import { DomainError, NotFoundError } from '../errors.js';
import { evenPositions, positionAt } from '../position.js';
import { attachments, boards, cardLabels, cards, columns, labels } from '../schema.js';
import { dispatchCardEvents, type CardEvent } from './automations.js';
import { syncParentChecklist } from './dependencies.js';
import {
  cardQuerySchema,
  createCardSchema,
  moveCardSchema,
  updateCardSchema,
  type CardQuery,
  type CreateCardInput,
  type MoveCardInput,
  type UpdateCardInput,
} from '../validation.js';
import { logActivity, type Actor } from './activity.js';
import { nextDue } from '../recurrence.js';
import { randomUUID } from 'node:crypto';
import { getColumnOrThrow } from './columns.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function resolveCardPosition(tx: Tx, columnId: string, index: number | undefined, excludeId?: string) {
  const rows = await tx
    .select({ id: cards.id, position: cards.position })
    .from(cards)
    .where(
      excludeId
        ? and(eq(cards.columnId, columnId), eq(cards.archived, false), ne(cards.id, excludeId))
        : and(eq(cards.columnId, columnId), eq(cards.archived, false)),
    )
    .orderBy(asc(cards.position));
  const pos = positionAt(
    rows.map((r) => r.position),
    index,
  );
  if (pos !== null) return pos;
  const fresh = evenPositions(rows.length);
  for (const [i, r] of rows.entries()) {
    await tx.update(cards).set({ position: fresh[i]! }).where(eq(cards.id, r.id));
  }
  return positionAt(fresh, index)!;
}

async function setLabels(tx: Tx, cardId: string, boardId: string, labelIds: string[]) {
  const unique = [...new Set(labelIds)];
  if (unique.length) {
    const valid = await tx
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.boardId, boardId), inArray(labels.id, unique)));
    if (valid.length !== unique.length) throw new DomainError('Uma ou mais etiquetas não pertencem a este quadro');
  }
  await tx.delete(cardLabels).where(eq(cardLabels.cardId, cardId));
  if (unique.length) await tx.insert(cardLabels).values(unique.map((labelId) => ({ cardId, labelId })));
}

async function labelIdsOf(db: Db | Tx, cardId: string) {
  const rows = await db.select({ id: cardLabels.labelId }).from(cardLabels).where(eq(cardLabels.cardId, cardId));
  return rows.map((r) => r.id);
}

export async function getCard(db: Db, id: string) {
  const [card] = await db.select().from(cards).where(eq(cards.id, id));
  if (!card) throw new NotFoundError('Card', id);
  return { ...card, labelIds: await labelIdsOf(db, id) };
}

export async function createCard(db: Db, columnId: string, input: CreateCardInput, actor: Actor = 'user') {
  const data = createCardSchema.parse(input);
  const created = await db.transaction(async (tx) => {
    const col = await getColumnOrThrow(tx, columnId);
    const position = await resolveCardPosition(tx, columnId, data.index);
    const [card] = await tx
      .insert(cards)
      .values({
        boardId: col.boardId,
        columnId,
        title: data.title,
        description: data.description ?? '',
        priority: data.priority ?? 'none',
        color: data.color ?? null,
        startDate: data.startDate ?? null,
        dueDate: data.dueDate ?? null,
        checklist: data.checklist ?? [],
        recurrence: data.recurrence ?? null,
        seriesId: data.recurrence ? randomUUID() : null,
        completedAt: col.isDone ? new Date() : null,
        position,
      })
      .returning();
    if (data.labelIds?.length) await setLabels(tx, card!.id, col.boardId, data.labelIds);
    await logActivity(tx, {
      boardId: col.boardId,
      cardId: card!.id,
      actor,
      action: 'card.created',
      payload: { title: card!.title, column: col.name },
    });
    return { ...card!, labelIds: data.labelIds ?? [] };
  });
  const base = { cardId: created.id, boardId: created.boardId };
  await dispatchCardEvents(db, [
    { type: 'card_created', ...base, columnId: created.columnId },
    ...(created.completedAt ? [{ type: 'card_completed' as const, ...base }] : []),
  ]);
  return created;
}

export async function updateCard(db: Db, id: string, input: UpdateCardInput, actor: Actor = 'user') {
  const { labelIds, ...data } = updateCardSchema.parse(input);
  const events: CardEvent[] = [];
  const result = await db.transaction(async (tx) => {
    const [prev] = await tx.select({ checklist: cards.checklist }).from(cards).where(eq(cards.id, id));
    const prevLabels = labelIds ? await labelIdsOf(tx, id) : [];
    if (data.coverAttachmentId) {
      const [att] = await tx.select().from(attachments).where(eq(attachments.id, data.coverAttachmentId));
      if (!att || att.cardId !== id || !/^image\//.test(att.mime)) throw new DomainError('A capa precisa ser uma imagem anexada a este card');
    }
    if (data.recurrence) {
      const [cur] = await tx.select({ seriesId: cards.seriesId }).from(cards).where(eq(cards.id, id));
      if (cur && !cur.seriesId) (data as Record<string, unknown>).seriesId = randomUUID();
      // Nova regra: permite gerar a próxima ocorrência de novo
      (data as Record<string, unknown>).recurrenceSpawned = false;
    }
    const [card] = Object.keys(data).length
      ? await tx.update(cards).set(data).where(eq(cards.id, id)).returning()
      : await tx.select().from(cards).where(eq(cards.id, id));
    if (!card) throw new NotFoundError('Card', id);
    if (labelIds) await setLabels(tx, id, card.boardId, labelIds);
    await logActivity(tx, {
      boardId: card.boardId,
      cardId: id,
      actor,
      action: 'card.updated',
      payload: { fields: [...Object.keys(data), ...(labelIds ? ['labelIds'] : [])] },
    });
    for (const l of new Set(labelIds ?? [])) if (!prevLabels.includes(l)) events.push({ type: 'label_added', cardId: id, boardId: card.boardId, labelId: l });
    const allDone = (list: { done: boolean }[] | undefined) => !!list?.length && list.every((i) => i.done);
    if (data.checklist && allDone(data.checklist) && !allDone(prev?.checklist)) events.push({ type: 'checklist_completed', cardId: id, boardId: card.boardId });
    return { ...card, labelIds: labelIds ?? (await labelIdsOf(tx, id)) };
  });
  await dispatchCardEvents(db, events);
  return result;
}

export async function moveCard(db: Db, id: string, input: MoveCardInput, actor: Actor = 'user') {
  const { columnId, index } = moveCardSchema.parse(input);
  const events: CardEvent[] = [];
  const result = await db.transaction(async (tx) => {
    const [card] = await tx.select().from(cards).where(eq(cards.id, id));
    if (!card) throw new NotFoundError('Card', id);
    const target = await getColumnOrThrow(tx, columnId);
    const crossBoard = target.boardId !== card.boardId;
    const position = await resolveCardPosition(tx, columnId, index, id);
    const completedAt = target.isDone ? (card.completedAt ?? new Date()) : null;
    // Etiquetas pertencem ao quadro: ao mudar de quadro, são removidas
    if (crossBoard) await tx.delete(cardLabels).where(eq(cardLabels.cardId, id));
    const [updated] = await tx
      .update(cards)
      .set({ columnId, boardId: target.boardId, position, completedAt })
      .where(eq(cards.id, id))
      .returning();
    // Concluiu um card recorrente: cria a próxima ocorrência (uma única vez)
    if (target.isDone && !card.completedAt && card.recurrence && !card.recurrenceSpawned) {
      await spawnNextOccurrence(tx, { ...card, recurrenceSpawned: false }, card.columnId === columnId ? null : card.columnId, actor);
    }
    if (card.columnId !== columnId) {
      const payload = { title: card.title, from: card.columnId, to: columnId, toName: target.name };
      await logActivity(tx, { boardId: card.boardId, cardId: id, actor, action: crossBoard ? 'card.moved_out' : 'card.moved', payload });
      if (crossBoard) await logActivity(tx, { boardId: target.boardId, cardId: id, actor, action: 'card.moved_in', payload });
      events.push({ type: 'card_moved', cardId: id, boardId: target.boardId, columnId });
    }
    if (target.isDone && !card.completedAt) events.push({ type: 'card_completed', cardId: id, boardId: target.boardId });
    return { ...updated!, labelIds: await labelIdsOf(tx, id), wasDone: !!card.completedAt };
  });
  const { wasDone, ...moved } = result;
  if (wasDone !== !!moved.completedAt && moved.parentCardId) await syncParentChecklist(db, id, !!moved.completedAt, actor);
  await dispatchCardEvents(db, events);
  return moved;
}

/**
 * Cria a próxima ocorrência de um card recorrente na coluna onde ele estava antes de ser concluído
 * (ou na primeira coluna não concluída do quadro), com checklist zerado e as mesmas etiquetas.
 */
async function spawnNextOccurrence(tx: Tx, card: typeof cards.$inferSelect, previousColumnId: string | null, actor: Actor) {
  const rule = card.recurrence!;
  const due = nextDue(rule, card.dueDate);
  await tx.update(cards).set({ recurrenceSpawned: true }).where(eq(cards.id, card.id));
  if (!due) return null; // passou da data final
  const shift = card.dueDate ? due.getTime() - card.dueDate.getTime() : 0;
  let columnId = previousColumnId;
  if (!columnId) {
    const [open] = await tx
      .select({ id: columns.id })
      .from(columns)
      .where(and(eq(columns.boardId, card.boardId), eq(columns.isDone, false)))
      .orderBy(asc(columns.position))
      .limit(1);
    columnId = open?.id ?? card.columnId;
  }
  const position = await resolveCardPosition(tx, columnId, 0);
  const [next] = await tx
    .insert(cards)
    .values({
      boardId: card.boardId,
      columnId,
      title: card.title,
      description: card.description,
      priority: card.priority,
      color: card.color,
      startDate: card.startDate ? new Date(card.startDate.getTime() + shift) : null,
      dueDate: due,
      checklist: card.checklist.map(({ cardId: _c, ...i }) => ({ ...i, done: false })),
      recurrence: rule,
      seriesId: card.seriesId ?? card.id,
      position,
    })
    .returning();
  const labelRows = await tx.select({ labelId: cardLabels.labelId }).from(cardLabels).where(eq(cardLabels.cardId, card.id));
  if (labelRows.length) await tx.insert(cardLabels).values(labelRows.map((l) => ({ cardId: next!.id, labelId: l.labelId })));
  await logActivity(tx, { boardId: card.boardId, cardId: next!.id, actor, action: 'card.recurred', payload: { title: card.title, due: due.toISOString() } });
  return next!;
}

/** Duplica um card (opcionalmente em outra coluna/quadro). Etiquetas só são copiadas no mesmo quadro. */
export async function duplicateCard(db: Db, id: string, input: { columnId?: string; title?: string; keepChecklist?: boolean } = {}, actor: Actor = 'user') {
  const src = await getCard(db, id);
  const columnId = input.columnId ?? src.columnId;
  const target = await db.transaction((tx) => getColumnOrThrow(tx, columnId));
  const sameBoard = target.boardId === src.boardId;
  return createCard(
    db,
    columnId,
    {
      title: input.title?.trim() || `${src.title} (cópia)`,
      description: src.description,
      priority: src.priority,
      color: src.color,
      startDate: src.startDate?.toISOString() ?? null,
      dueDate: src.dueDate?.toISOString() ?? null,
      checklist: input.keepChecklist === false ? [] : src.checklist.map(({ cardId: _c, ...i }) => ({ ...i })),
      labelIds: sameBoard ? src.labelIds : [],
      recurrence: src.recurrence,
    },
    actor,
  );
}

export async function deleteCard(db: Db, id: string, actor: Actor = 'user') {
  const [card] = await db.delete(cards).where(eq(cards.id, id)).returning();
  if (!card) throw new NotFoundError('Card', id);
  await logActivity(db, { boardId: card.boardId, actor, action: 'card.deleted', payload: { title: card.title } });
  // Subtarefa excluída: o item do checklist do card pai volta a ser um item comum
  if (card.parentCardId) {
    const [parent] = await db.select({ checklist: cards.checklist }).from(cards).where(eq(cards.id, card.parentCardId));
    if (parent?.checklist.some((i) => i.cardId === id)) {
      await db
        .update(cards)
        .set({ checklist: parent.checklist.map((i) => (i.cardId === id ? { id: i.id, text: i.text, done: i.done } : i)) })
        .where(eq(cards.id, card.parentCardId));
    }
  }
  // Subtarefas deste card perdem o vínculo
  await db.update(cards).set({ parentCardId: null }).where(eq(cards.parentCardId, id));
}

/** Busca de cards entre quadros: texto, prioridade, prazos, atrasados. */
export async function searchCards(db: Db, query: CardQuery = {}) {
  const q = cardQuerySchema.parse(query);
  const conds: SQL[] = [];
  if (!q.includeArchived) conds.push(eq(cards.archived, false));
  if (q.completedAfter) conds.push(gte(cards.completedAt, q.completedAfter));
  else if (!q.includeCompleted) conds.push(isNull(cards.completedAt));
  if (q.staleDays) conds.push(lt(cards.updatedAt, new Date(Date.now() - q.staleDays * 86_400_000)));
  if (q.boardId) conds.push(eq(cards.boardId, q.boardId));
  if (q.priority) conds.push(eq(cards.priority, q.priority));
  if (q.q) {
    const term = `%${q.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    conds.push(or(ilike(cards.title, term), ilike(cards.description, term))!);
  }
  if (q.dueBefore) conds.push(lte(cards.dueDate, q.dueBefore));
  if (q.dueAfter) conds.push(gte(cards.dueDate, q.dueAfter));
  if (q.overdue) conds.push(isNotNull(cards.dueDate), lt(cards.dueDate, new Date()));

  const rows = await db
    .select({
      card: cards,
      columnName: columns.name,
      boardName: boards.name,
      boardColor: boards.color,
    })
    .from(cards)
    .innerJoin(columns, eq(columns.id, cards.columnId))
    .innerJoin(boards, eq(boards.id, cards.boardId))
    .where(and(...conds))
    .orderBy(asc(cards.dueDate), asc(cards.position))
    .limit(q.limit ?? 100);

  return rows.map((r) => ({ ...r.card, columnName: r.columnName, boardName: r.boardName, boardColor: r.boardColor }));
}
