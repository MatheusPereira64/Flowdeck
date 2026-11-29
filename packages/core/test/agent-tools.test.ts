import { beforeEach, describe, expect, it } from 'vitest';
import { agentToolMap, agentTools, toolJsonSchema } from '../src/index.js';
import { db, makeBoard, resetDb } from './helpers.js';

beforeEach(resetDb);
const ctx = { db, actor: 'agent:teste' };
const run = (name: string, args: object) => agentToolMap.get(name)!.run(args as never, ctx as never);

describe('ferramentas dos agentes', () => {
  it('todas têm nome único, descrição e JSON Schema', () => {
    const names = agentTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of agentTools) {
      expect(t.description.length).toBeGreaterThan(10);
      expect(toolJsonSchema(t)).toMatchObject({ type: 'object' });
    }
  });

  it('cria e move cards referenciando quadro e coluna pelo nome', async () => {
    await makeBoard('Rotina');
    const card = (await run('create_card', { board: 'rotina', column: 'a fazer', title: 'Correr', checklist: ['aquecer'] })) as { id: string };
    await run('move_card', { cardId: card.id, column: 'Fazendo' });
    const got = (await run('get_card', { cardId: card.id })) as { title: string; checklist: unknown[]; blockedBy: unknown[] };
    expect(got.title).toBe('Correr');
    expect(got.checklist).toHaveLength(1);
    expect(got.blockedBy).toEqual([]);
    await expect(run('move_card', { cardId: card.id, column: 'Não existe' })).rejects.toThrow(/Colunas/);
  });

  it('cria automação por nomes e o painel mostra métricas', async () => {
    await makeBoard('Trabalho');
    const r = (await run('create_automation', { board: 'Trabalho', trigger: { type: 'card_moved', column: 'Concluído' }, actions: [{ type: 'check_checklist' }] })) as { rule: string };
    expect(r.rule).toMatch(/Concluído/);
    const dash = (await run('get_dashboard', { board: 'Trabalho' })) as { summary: { open: number } };
    expect(dash.summary.open).toBe(0);
  });
});
