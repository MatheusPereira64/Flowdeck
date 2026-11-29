import { beforeEach, describe, expect, it } from 'vitest';
import { completeCard, createCard, getBoardDetail, getCard, moveCard, searchEverything, updateCard } from '../src/index.js';
import { db, makeBoard, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('cards', () => {
  it('cria, ordena e move entre colunas', async () => {
    const { todo, doing } = await makeBoard();
    const a = await createCard(db, todo.id, { title: 'A' });
    const b = await createCard(db, todo.id, { title: 'B' });
    await createCard(db, todo.id, { title: 'Topo', index: 0 });
    let board = await getBoardDetail(db, todo.boardId);
    expect(board.columns[0]!.cards.map((c) => c.title)).toEqual(['Topo', 'A', 'B']);

    await moveCard(db, b.id, { columnId: doing.id, index: 0 });
    board = await getBoardDetail(db, todo.boardId);
    expect(board.columns[1]!.cards.map((c) => c.id)).toEqual([b.id]);
    expect((await getCard(db, a.id)).completedAt).toBeNull();
  });

  it('mover para a coluna concluída marca completedAt; voltar limpa', async () => {
    const { todo, done } = await makeBoard();
    const c = await createCard(db, todo.id, { title: 'X' });
    await moveCard(db, c.id, { columnId: done.id });
    expect((await getCard(db, c.id)).completedAt).not.toBeNull();
    await moveCard(db, c.id, { columnId: todo.id });
    expect((await getCard(db, c.id)).completedAt).toBeNull();
  });

  it('concluir um card recorrente cria a próxima ocorrência uma única vez', async () => {
    const { todo } = await makeBoard();
    const due = new Date(Date.now() + 3_600_000).toISOString();
    const c = await createCard(db, todo.id, { title: 'Pagar conta', dueDate: due, recurrence: { freq: 'monthly' }, checklist: [{ id: '1', text: 'boleto', done: true }] });
    await completeCard(db, c.id);
    await moveCard(db, c.id, { columnId: todo.id });
    await completeCard(db, c.id);
    const board = await getBoardDetail(db, todo.boardId);
    const copies = board.columns.flatMap((col) => col.cards).filter((x) => x.title === 'Pagar conta' && !x.completedAt);
    expect(copies).toHaveLength(1);
    expect(copies[0]!.checklist[0]!.done).toBe(false);
    expect(new Date(copies[0]!.dueDate!).getTime()).toBeGreaterThan(new Date(due).getTime());
  });

  it('valida a capa: só imagem anexada ao próprio card', async () => {
    const { todo } = await makeBoard();
    const c = await createCard(db, todo.id, { title: 'X' });
    await expect(updateCard(db, c.id, { coverAttachmentId: crypto.randomUUID() })).rejects.toThrow(/capa/);
  });

  it('busca global encontra pelo checklist e pela descrição', async () => {
    const { todo } = await makeBoard();
    await createCard(db, todo.id, { title: 'Estudar', description: 'arquitetura de agentes', checklist: [{ id: '1', text: 'Ler docs do MCP', done: false }] });
    const hits = await searchEverything(db, 'mcp');
    expect(hits[0]).toMatchObject({ type: 'card', title: 'Estudar' });
    expect(hits[0]!.snippet).toMatch(/MCP/);
    expect(await searchEverything(db, 'x')).toEqual([]);
  });
});
