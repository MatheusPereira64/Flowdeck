import { beforeEach, describe, expect, it } from 'vitest';
import { createAutomation, createCard, createLabel, getCard, listAutomations, listComments, moveCard, updateCard } from '../src/index.js';
import { db, makeBoard, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('automações', () => {
  it('ao entrar na coluna concluída, marca o checklist e comenta', async () => {
    const { board, todo, done } = await makeBoard();
    await createAutomation(db, board.id, { trigger: { type: 'card_moved', columnId: done.id }, actions: [{ type: 'check_checklist' }, { type: 'add_comment', text: 'Feito!' }] });
    const c = await createCard(db, todo.id, { title: 'X', checklist: [{ id: '1', text: 'a', done: false }] });
    await moveCard(db, c.id, { columnId: done.id });
    expect((await getCard(db, c.id)).checklist.every((i) => i.done)).toBe(true);
    const comments = await listComments(db, c.id);
    expect(comments[0]).toMatchObject({ content: 'Feito!' });
    expect(comments[0]!.author).toMatch(/^automation:/);
    expect((await listAutomations(db, board.id))[0]!.runCount).toBe(1);
  });

  it('etiqueta adicionada → prioridade; checklist completo → conclui', async () => {
    const { board, todo } = await makeBoard();
    const urgent = await createLabel(db, board.id, { name: 'Urgente', color: '#ef4444' });
    await createAutomation(db, board.id, { trigger: { type: 'label_added', labelId: urgent.id }, actions: [{ type: 'set_priority', priority: 'urgent' }] });
    await createAutomation(db, board.id, { trigger: { type: 'checklist_completed' }, actions: [{ type: 'complete' }] });
    const c = await createCard(db, todo.id, { title: 'X', checklist: [{ id: '1', text: 'a', done: false }] });
    await updateCard(db, c.id, { labelIds: [urgent.id] });
    expect((await getCard(db, c.id)).priority).toBe('urgent');
    await updateCard(db, c.id, { checklist: [{ id: '1', text: 'a', done: true }] });
    expect((await getCard(db, c.id)).completedAt).not.toBeNull();
  });

  it('regras que se chamam em laço param (limite de encadeamento)', async () => {
    const { board, todo, doing } = await makeBoard();
    await createAutomation(db, board.id, { trigger: { type: 'card_moved', columnId: todo.id }, actions: [{ type: 'move_to_column', columnId: doing.id }] });
    await createAutomation(db, board.id, { trigger: { type: 'card_moved', columnId: doing.id }, actions: [{ type: 'move_to_column', columnId: todo.id }] });
    const c = await createCard(db, doing.id, { title: 'Laço' });
    await moveCard(db, c.id, { columnId: todo.id });
    const runs = (await listAutomations(db, board.id)).reduce((s, r) => s + r.runCount, 0);
    expect(runs).toBeLessThanOrEqual(3);
  });

  it('recusa colunas de outro quadro', async () => {
    const a = await makeBoard('A');
    const b = await makeBoard('B');
    await expect(createAutomation(db, a.board.id, { trigger: { type: 'card_moved', columnId: b.todo.id }, actions: [{ type: 'complete' }] })).rejects.toThrow(/coluna/);
  });
});
