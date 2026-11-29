import { beforeEach, describe, expect, it } from 'vitest';
import { addDependency, completeCard, convertChecklistItem, createCard, deleteCard, getBoardDetail, getCard, getCardRelations, moveCard } from '../src/index.js';
import { db, makeBoard, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('dependências e subtarefas', () => {
  it('bloqueios contam só enquanto o bloqueador está aberto e ciclos são recusados', async () => {
    const { todo } = await makeBoard();
    const a = await createCard(db, todo.id, { title: 'A' });
    const b = await createCard(db, todo.id, { title: 'B' });
    const c = await createCard(db, todo.id, { title: 'C' });
    await addDependency(db, a.id, b.id);
    await addDependency(db, b.id, c.id);
    await expect(addDependency(db, c.id, a.id)).rejects.toThrow(/ciclo/);
    await expect(addDependency(db, a.id, a.id)).rejects.toThrow();
    const count = async () => (await getBoardDetail(db, todo.boardId)).columns[0]!.cards.find((x) => x.id === a.id)!.blockedBy;
    expect(await count()).toBe(1);
    await completeCard(db, b.id);
    expect(await count()).toBe(0);
    expect((await getCardRelations(db, a.id)).isBlocked).toBe(false);
  });

  it('item do checklist vira subtarefa sincronizada com o pai', async () => {
    const { todo } = await makeBoard();
    const parent = await createCard(db, todo.id, { title: 'Pai', checklist: [{ id: 'i1', text: 'Fazer X', done: false }] });
    const sub = await convertChecklistItem(db, parent.id, 'Fazer X');
    expect(sub.parentCardId).toBe(parent.id);
    expect((await getCard(db, parent.id)).checklist[0]!.cardId).toBe(sub.id);
    await expect(convertChecklistItem(db, parent.id, 'i1')).rejects.toThrow(/já virou/);

    await completeCard(db, sub.id);
    expect((await getCard(db, parent.id)).checklist[0]!.done).toBe(true);
    await moveCard(db, sub.id, { columnId: todo.id });
    expect((await getCard(db, parent.id)).checklist[0]!.done).toBe(false);

    await deleteCard(db, sub.id);
    expect((await getCard(db, parent.id)).checklist[0]!.cardId).toBeUndefined();
  });
});
