#!/usr/bin/env node
/**
 * Servidor MCP (stdio) do Kanban Local.
 * IMPORTANTE: em stdio, stdout é o canal do protocolo — logs só via stderr.
 */
import {
  addPlanNode,
  closeDb,
  createBoard,
  createCard,
  createColumn,
  createLabel,
  createPlanTree,
  deleteCard,
  getBoardDetail,
  getCard,
  getDb,
  getPlanTree,
  listActivity,
  listBoards,
  listPlanTrees,
  moveCard,
  priorities,
  searchCards,
  updateCard,
  updatePlanNode,
} from '@kanban/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const db = getDb();
const ACTOR = `agent:${process.env.KANBAN_AGENT_NAME ?? 'mcp'}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const server = new McpServer({ name: 'kanban-local', version: '0.1.0' });

const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
const fail = (err: unknown) => ({
  isError: true,
  content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
});

/** Envolve o handler para devolver erros de domínio/validação como resultado de ferramenta. */
function safe<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A) => {
    try {
      return ok(await fn(args));
    } catch (err) {
      return fail(err);
    }
  };
}

/** Aceita id ou nome (case-insensitive) do quadro. */
async function resolveBoardId(ref: string): Promise<string> {
  if (UUID_RE.test(ref)) return ref;
  const all = await listBoards(db);
  const match = all.filter((b) => b.name.toLowerCase() === ref.trim().toLowerCase());
  if (match.length === 1) return match[0]!.id;
  if (match.length > 1) throw new Error(`Mais de um quadro com o nome "${ref}"; use o id`);
  throw new Error(`Quadro não encontrado: "${ref}". Use list_boards para ver os disponíveis.`);
}

async function resolveColumn(boardRef: string, columnRef: string) {
  const board = await getBoardDetail(db, await resolveBoardId(boardRef));
  const col = UUID_RE.test(columnRef)
    ? board.columns.find((c) => c.id === columnRef)
    : board.columns.find((c) => c.name.toLowerCase() === columnRef.trim().toLowerCase());
  if (!col) {
    throw new Error(`Coluna "${columnRef}" não existe. Colunas: ${board.columns.map((c) => c.name).join(', ')}`);
  }
  return { board, col };
}

const compactCard = (c: { id: string; title: string; priority: string; dueDate: Date | string | null; labelIds?: string[] }) => ({
  id: c.id,
  title: c.title,
  priority: c.priority,
  dueDate: c.dueDate,
  labelIds: c.labelIds,
});

const dateArg = z.string().describe('Data ISO 8601, ex.: 2026-12-01 ou 2026-12-01T18:00:00-04:00');

server.registerTool(
  'list_boards',
  { description: 'Lista os quadros (projetos/áreas da rotina) com id, nome e descrição.', inputSchema: {} },
  safe(async () => (await listBoards(db)).map(({ id, name, description, color }) => ({ id, name, description, color }))),
);

server.registerTool(
  'get_board',
  {
    description: 'Retorna um quadro com colunas, cards (resumidos) e etiquetas. Aceita id ou nome do quadro.',
    inputSchema: { board: z.string().describe('id ou nome do quadro') },
  },
  safe(async ({ board }) => {
    const b = await getBoardDetail(db, await resolveBoardId(board));
    return {
      id: b.id,
      name: b.name,
      description: b.description,
      labels: b.labels.map(({ id, name }) => ({ id, name })),
      columns: b.columns.map((c) => ({
        id: c.id,
        name: c.name,
        isDone: c.isDone,
        wipLimit: c.wipLimit,
        cards: c.cards.map(compactCard),
      })),
    };
  }),
);

server.registerTool(
  'create_board',
  {
    description: 'Cria um quadro. Sem `columns`, cria Backlog / A fazer / Em andamento / Concluído. A última coluna vira a de concluídos.',
    inputSchema: {
      name: z.string(),
      description: z.string().optional(),
      color: z.string().optional().describe('#RRGGBB'),
      columns: z.array(z.string()).optional(),
    },
  },
  safe(async (args) => createBoard(db, args, ACTOR)),
);

server.registerTool(
  'create_column',
  {
    description: 'Adiciona uma coluna a um quadro.',
    inputSchema: {
      board: z.string().describe('id ou nome do quadro'),
      name: z.string(),
      isDone: z.boolean().optional().describe('Marca a coluna como "concluído"'),
      index: z.number().int().min(0).optional(),
    },
  },
  safe(async ({ board, ...rest }) => createColumn(db, await resolveBoardId(board), rest, ACTOR)),
);

server.registerTool(
  'create_card',
  {
    description: 'Cria um card numa coluna. Use get_board para descobrir colunas e etiquetas.',
    inputSchema: {
      board: z.string().describe('id ou nome do quadro'),
      column: z.string().describe('id ou nome da coluna'),
      title: z.string(),
      description: z.string().optional(),
      priority: z.enum(priorities).optional(),
      dueDate: dateArg.optional(),
      startDate: dateArg.optional(),
      labelIds: z.array(z.string()).optional(),
      checklist: z.array(z.string()).optional().describe('Itens de checklist (texto)'),
    },
  },
  safe(async ({ board, column, checklist, ...rest }) => {
    const { col } = await resolveColumn(board, column);
    return createCard(
      db,
      col.id,
      { ...rest, checklist: checklist?.map((text, i) => ({ id: `${Date.now()}-${i}`, text, done: false })) },
      ACTOR,
    );
  }),
);

server.registerTool(
  'update_card',
  {
    description: 'Atualiza campos de um card. Para limpar prazo, envie dueDate: null.',
    inputSchema: {
      cardId: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      priority: z.enum(priorities).optional(),
      dueDate: dateArg.nullable().optional(),
      startDate: dateArg.nullable().optional(),
      labelIds: z.array(z.string()).optional(),
      archived: z.boolean().optional(),
    },
  },
  safe(async ({ cardId, ...rest }) => updateCard(db, cardId, rest, ACTOR)),
);

server.registerTool(
  'toggle_checklist_item',
  {
    description: 'Marca/desmarca um item do checklist de um card (por id do item ou texto).',
    inputSchema: { cardId: z.string(), item: z.string().describe('id ou texto do item'), done: z.boolean() },
  },
  safe(async ({ cardId, item, done }) => {
    const card = await getCard(db, cardId);
    let found = false;
    const checklist = card.checklist.map((i) => {
      if (i.id === item || i.text.toLowerCase() === item.toLowerCase()) {
        found = true;
        return { ...i, done };
      }
      return i;
    });
    if (!found) throw new Error(`Item "${item}" não encontrado no checklist`);
    return updateCard(db, cardId, { checklist }, ACTOR);
  }),
);

server.registerTool(
  'move_card',
  {
    description: 'Move um card para outra coluna (do mesmo quadro). `index` 0 = topo; omitido = final.',
    inputSchema: {
      cardId: z.string(),
      column: z.string().describe('id ou nome da coluna de destino'),
      index: z.number().int().min(0).optional(),
    },
  },
  safe(async ({ cardId, column, index }) => {
    const card = await getCard(db, cardId);
    const { col } = await resolveColumn(card.boardId, column);
    return moveCard(db, cardId, { columnId: col.id, index }, ACTOR);
  }),
);

server.registerTool(
  'complete_card',
  {
    description: 'Conclui um card movendo-o para a coluna marcada como "concluído" do quadro.',
    inputSchema: { cardId: z.string() },
  },
  safe(async ({ cardId }) => {
    const card = await getCard(db, cardId);
    const board = await getBoardDetail(db, card.boardId);
    const done = board.columns.find((c) => c.isDone) ?? board.columns.at(-1);
    if (!done) throw new Error('Quadro sem colunas');
    return moveCard(db, cardId, { columnId: done.id }, ACTOR);
  }),
);

server.registerTool(
  'delete_card',
  {
    description: 'Exclui um card permanentemente. Prefira update_card com archived: true quando possível.',
    inputSchema: { cardId: z.string() },
    annotations: { destructiveHint: true },
  },
  safe(async ({ cardId }) => {
    await deleteCard(db, cardId, ACTOR);
    return { deleted: cardId };
  }),
);

server.registerTool(
  'search_cards',
  {
    description: 'Busca cards em todos os quadros por texto, prioridade e prazo. Por padrão ignora concluídos.',
    inputSchema: {
      q: z.string().optional(),
      board: z.string().optional().describe('id ou nome do quadro'),
      priority: z.enum(priorities).optional(),
      dueBefore: dateArg.optional(),
      dueAfter: dateArg.optional(),
      overdue: z.boolean().optional(),
      includeCompleted: z.boolean().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
  },
  safe(async ({ board, ...rest }) => {
    const boardId = board ? await resolveBoardId(board) : undefined;
    return (await searchCards(db, { ...rest, boardId })).map((c) => ({
      ...compactCard(c),
      board: c.boardName,
      column: c.columnName,
      completedAt: c.completedAt,
    }));
  }),
);

server.registerTool(
  'upcoming_deadlines',
  {
    description: 'Agenda: cards com prazo nos próximos N dias (padrão 7), mais os atrasados.',
    inputSchema: { days: z.number().int().min(1).max(365).optional() },
  },
  safe(async ({ days }) => {
    const until = new Date(Date.now() + (days ?? 7) * 86_400_000).toISOString();
    const cards = await searchCards(db, { dueBefore: until, limit: 200 });
    const now = Date.now();
    return cards
      .filter((c) => c.dueDate)
      .map((c) => ({
        ...compactCard(c),
        board: c.boardName,
        column: c.columnName,
        overdue: new Date(c.dueDate!).getTime() < now,
      }));
  }),
);

server.registerTool(
  'create_label',
  {
    description: 'Cria uma etiqueta num quadro.',
    inputSchema: { board: z.string(), name: z.string(), color: z.string().optional().describe('#RRGGBB') },
  },
  safe(async ({ board, ...rest }) => createLabel(db, await resolveBoardId(board), rest)),
);

server.registerTool(
  'recent_activity',
  {
    description: 'Histórico recente de ações (de você e dos agentes) num quadro.',
    inputSchema: { board: z.string(), limit: z.number().int().min(1).max(200).optional() },
  },
  safe(async ({ board, limit }) => listActivity(db, { boardId: await resolveBoardId(board), limit })),
);

// Árvores de planos
server.registerTool(
  'list_plan_trees',
  { description: 'Lista as árvores de planos/caminhos com progresso.', inputSchema: {} },
  safe(async () => listPlanTrees(db)),
);

server.registerTool(
  'get_plan_tree',
  { description: 'Retorna uma árvore de planos com nós e arestas.', inputSchema: { treeId: z.string() } },
  safe(async ({ treeId }) => {
    const t = await getPlanTree(db, treeId);
    return {
      id: t.id,
      name: t.name,
      description: t.description,
      nodes: t.nodes.map((n) => ({ id: n.id, ...n.data })),
      edges: t.edges.map(({ source, target, label }) => ({ source, target, label })),
    };
  }),
);

server.registerTool(
  'create_plan_tree',
  {
    description: 'Cria uma árvore de planos vazia (adicione nós com add_plan_node).',
    inputSchema: { name: z.string(), description: z.string().optional() },
  },
  safe(async (args) => createPlanTree(db, args)),
);

server.registerTool(
  'add_plan_node',
  {
    description: 'Adiciona um nó à árvore; com parentId vira filho desse nó. Pode ligar a um card.',
    inputSchema: {
      treeId: z.string(),
      label: z.string(),
      parentId: z.string().optional(),
      status: z.enum(['todo', 'doing', 'done', 'blocked']).optional(),
      notes: z.string().optional(),
      cardId: z.string().optional(),
    },
  },
  safe(async ({ treeId, ...rest }) => (await addPlanNode(db, treeId, rest)).node),
);

server.registerTool(
  'update_plan_node',
  {
    description: 'Atualiza rótulo, status, notas ou card vinculado de um nó.',
    inputSchema: {
      treeId: z.string(),
      nodeId: z.string(),
      label: z.string().optional(),
      status: z.enum(['todo', 'doing', 'done', 'blocked']).optional(),
      notes: z.string().optional(),
      cardId: z.string().nullable().optional(),
    },
  },
  safe(async ({ treeId, nodeId, ...patch }) => {
    const t = await updatePlanNode(db, treeId, nodeId, patch);
    return { id: t.id, updatedNode: t.nodes.find((n) => n.id === nodeId) };
  }),
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[kanban-mcp] pronto (actor=${ACTOR})`);

const shutdown = async () => {
  await server.close();
  await closeDb();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
