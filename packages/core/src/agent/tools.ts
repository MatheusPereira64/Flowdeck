import { z } from 'zod';
import type { Db } from '../db.js';
import { listActivity } from '../services/activity.js';
import { createBoard, getBoardDetail, listBoards, updateBoard } from '../services/boards.js';
import { createCard, deleteCard, duplicateCard, getCard, moveCard, searchCards, updateCard } from '../services/cards.js';
import { addComment, listComments } from '../services/comments.js';
import { listAttachments, readAttachmentForAgent } from '../services/attachments.js';
import { getDashboard } from '../services/dashboard.js';
import { runBackup } from '../services/backup.js';
import { addDependency, convertChecklistItem, getCardRelations, removeDependency } from '../services/dependencies.js';
import { createAutomation, deleteAutomation, describeAutomation, listAutomations, updateAutomation } from '../services/automations.js';
import { createColumn } from '../services/columns.js';
import { completeCard, getMyDay } from '../services/today.js';
import { searchEverything } from '../services/search.js';
import { createDocument, getDocument, listDocuments, updateDocument } from '../services/documents.js';
import { createDrawing, getDrawing, listDrawings, updateDrawing } from '../services/drawings.js';
import { createLabel } from '../services/labels.js';
import { addPlanNode, createPlanTree, getPlanTree, listPlanTrees, updatePlanNode } from '../services/planTrees.js';
import { priorities } from '../validation.js';
import { buildElements, flowchartSpecs, mindmapSpecs, nextOrigin, type ShapeSpec } from './excalidraw.js';

/**
 * Ferramentas do agente — fonte única usada pelo servidor MCP e pelo Chat do app.
 */
export type ToolContext = { db: Db; actor: string };
export type AgentTool = {
  name: string;
  description: string;
  shape: z.ZodRawShape;
  destructive?: boolean;
  run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;
};

function tool<S extends z.ZodRawShape>(def: {
  name: string;
  description: string;
  shape: S;
  destructive?: boolean;
  run: (args: z.infer<z.ZodObject<S>>, ctx: ToolContext) => Promise<unknown>;
}): AgentTool {
  return {
    ...def,
    run: (args, ctx) => def.run(z.object(def.shape).parse(args), ctx),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const norm = (s: string) => s.trim().toLowerCase();

/** Aceita id ou nome (case-insensitive) do quadro. */
export async function resolveBoardId(db: Db, ref: string): Promise<string> {
  if (UUID_RE.test(ref)) return ref;
  const all = await listBoards(db);
  const match = all.filter((b) => norm(b.name) === norm(ref));
  if (match.length === 1) return match[0]!.id;
  if (match.length > 1) throw new Error(`Mais de um quadro com o nome "${ref}"; use o id`);
  throw new Error(`Quadro não encontrado: "${ref}". Quadros: ${all.map((b) => b.name).join(', ') || '(nenhum)'}`);
}

async function resolveColumn(db: Db, boardRef: string, columnRef: string) {
  const board = await getBoardDetail(db, await resolveBoardId(db, boardRef));
  const col = UUID_RE.test(columnRef)
    ? board.columns.find((c) => c.id === columnRef)
    : board.columns.find((c) => norm(c.name) === norm(columnRef));
  if (!col) throw new Error(`Coluna "${columnRef}" não existe. Colunas: ${board.columns.map((c) => c.name).join(', ')}`);
  return { board, col };
}

async function resolveDrawing(db: Db, ref: string | undefined, title: string | undefined) {
  if (ref) {
    if (UUID_RE.test(ref)) return getDrawing(db, ref);
    const found = (await listDrawings(db)).find((d) => norm(d.name) === norm(ref));
    if (found) return getDrawing(db, found.id);
  }
  return createDrawing(db, { name: title ?? ref ?? 'Desenho do agente' });
}

async function resolveDocument(db: Db, ref: string) {
  if (UUID_RE.test(ref)) return getDocument(db, ref);
  const found = (await listDocuments(db, { q: ref })).find((d) => norm(d.title) === norm(ref)) ?? (await listDocuments(db, { q: ref }))[0];
  if (!found) throw new Error(`Documento não encontrado: "${ref}". Use list_documents.`);
  return getDocument(db, found.id);
}

async function appendToDrawing(db: Db, ref: string | undefined, title: string | undefined, build: (origin: { x: number; y: number }) => ShapeSpec[]) {
  const drawing = await resolveDrawing(db, ref, title);
  const scene = drawing.scene as { elements?: { x: number; y: number; height: number; isDeleted?: boolean }[] };
  const existing = scene.elements ?? [];
  const els = buildElements(build(nextOrigin(existing)));
  await updateDrawing(db, drawing.id, { scene: { ...scene, elements: [...existing, ...els] } });
  return { drawingId: drawing.id, drawingName: drawing.name, added: els.length, url: `/drawings/${drawing.id}` };
}

const compactCard = (c: { id: string; title: string; priority: string; dueDate: Date | string | null; labelIds?: string[] }) => ({
  id: c.id,
  title: c.title,
  priority: c.priority,
  dueDate: c.dueDate,
  labelIds: c.labelIds,
});

const recurrenceArg = z
  .object({
    freq: z.enum(['daily', 'weekdays', 'weekly', 'monthly', 'interval']).describe('daily=todo dia, weekdays=dias úteis, weekly=semanal (use weekdays), monthly=mensal, interval=a cada N dias'),
    interval: z.number().int().min(1).optional().describe('a cada N dias/semanas/meses'),
    weekdays: z.array(z.number().int().min(0).max(6)).optional().describe('0=domingo ... 6=sábado (para weekly)'),
    until: z.string().optional().describe('data final YYYY-MM-DD'),
  })
  .describe('Repetição: ao concluir o card, a próxima ocorrência é criada automaticamente');

const dateArg = z.string().describe('Data ISO 8601, ex.: 2026-12-01 ou 2026-12-01T18:00:00-04:00');
const statusEnum = z.enum(['todo', 'doing', 'done', 'blocked']);
const shapeSchema = z.object({
  ref: z.string().optional().describe('Identificador para ligar setas (ex.: "a")'),
  type: z.enum(['rectangle', 'ellipse', 'diamond', 'text', 'arrow']),
  text: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  color: z.string().optional().describe('#RRGGBB'),
  from: z.string().optional().describe('Seta: ref da forma de origem'),
  to: z.string().optional().describe('Seta: ref da forma de destino'),
});

export const agentTools: AgentTool[] = [
  tool({
    name: 'global_search',
    description: 'Busca em tudo: cards, documentos, quadros, árvores de planos, desenhos e conversas. Use quando não souber onde algo está.',
    shape: { q: z.string().min(2) },
    run: async ({ q }, { db }) => (await searchEverything(db, q, 8)).map(({ type, id, title, subtitle, snippet }) => ({ type, id, title, subtitle, snippet })),
  }),
  tool({
    name: 'list_boards',
    description: 'Lista os quadros (projetos/áreas da rotina) com id, nome e descrição.',
    shape: {},
    run: async (_a, { db }) => (await listBoards(db)).map(({ id, name, description, color }) => ({ id, name, description, color })),
  }),
  tool({
    name: 'get_board',
    description: 'Retorna um quadro com colunas, cards (resumidos) e etiquetas. Aceita id ou nome do quadro.',
    shape: { board: z.string().describe('id ou nome do quadro') },
    run: async ({ board }, { db }) => {
      const b = await getBoardDetail(db, await resolveBoardId(db, board));
      return {
        id: b.id,
        name: b.name,
        description: b.description,
        labels: b.labels.map(({ id, name }) => ({ id, name })),
        columns: b.columns.map((c) => ({ id: c.id, name: c.name, isDone: c.isDone, wipLimit: c.wipLimit, cards: c.cards.map(compactCard) })),
      };
    },
  }),
  tool({
    name: 'create_board',
    description: 'Cria um quadro. Sem `columns`, cria Backlog / A fazer / Em andamento / Concluído. A última coluna vira a de concluídos.',
    shape: {
      name: z.string(),
      description: z.string().optional(),
      color: z.string().optional().describe('#RRGGBB'),
      columns: z.array(z.string()).optional(),
    },
    run: (a, { db, actor }) => createBoard(db, a, actor),
  }),
  tool({
    name: 'update_board',
    description:
      'Altera nome, descrição, cor ou fundo de um quadro. Fundos: "" (padrão), "grad:ocean|forest|sunset|aurora|berry|slate|sky|amber", cor "#RRGGBB" ou URL https de imagem.',
    shape: {
      board: z.string().describe('id ou nome do quadro'),
      name: z.string().optional(),
      description: z.string().optional(),
      color: z.string().optional(),
      background: z.string().optional(),
    },
    run: async ({ board, ...rest }, { db, actor }) => updateBoard(db, await resolveBoardId(db, board), rest, actor),
  }),
  tool({
    name: 'create_column',
    description: 'Adiciona uma coluna (status) a um quadro.',
    shape: {
      board: z.string().describe('id ou nome do quadro'),
      name: z.string(),
      isDone: z.boolean().optional().describe('Marca a coluna como "concluído"'),
      index: z.number().int().min(0).optional(),
    },
    run: async ({ board, ...rest }, { db, actor }) => createColumn(db, await resolveBoardId(db, board), rest, actor),
  }),
  tool({
    name: 'create_card',
    description: 'Cria um card numa coluna. Use get_board para descobrir colunas e etiquetas.',
    shape: {
      board: z.string().describe('id ou nome do quadro'),
      column: z.string().describe('id ou nome da coluna'),
      title: z.string(),
      description: z.string().optional(),
      priority: z.enum(priorities).optional(),
      dueDate: dateArg.optional(),
      startDate: dateArg.optional(),
      color: z.string().optional().describe('Cor da capa #RRGGBB'),
      labelIds: z.array(z.string()).optional(),
      checklist: z.array(z.string()).optional().describe('Itens de checklist (texto)'),
      recurrence: recurrenceArg.optional(),
    },
    run: async ({ board, column, checklist, ...rest }, { db, actor }) => {
      const { col } = await resolveColumn(db, board, column);
      return createCard(db, col.id, { ...rest, checklist: checklist?.map((text, i) => ({ id: `${Date.now()}-${i}`, text, done: false })) }, actor);
    },
  }),
  tool({
    name: 'update_card',
    description: 'Atualiza campos de um card. Para limpar prazo, envie dueDate: null. Para parar de repetir, recurrence: null.',
    shape: {
      cardId: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      priority: z.enum(priorities).optional(),
      dueDate: dateArg.nullable().optional(),
      startDate: dateArg.nullable().optional(),
      color: z.string().nullable().optional().describe('Cor da capa #RRGGBB'),
      labelIds: z.array(z.string()).optional(),
      archived: z.boolean().optional(),
      recurrence: recurrenceArg.nullable().optional(),
    },
    run: ({ cardId, ...rest }, { db, actor }) => updateCard(db, cardId, rest, actor),
  }),
  tool({
    name: 'toggle_checklist_item',
    description: 'Marca/desmarca um item do checklist de um card (por id do item ou texto).',
    shape: { cardId: z.string(), item: z.string().describe('id ou texto do item'), done: z.boolean() },
    run: async ({ cardId, item, done }, { db, actor }) => {
      const card = await getCard(db, cardId);
      let found = false;
      const checklist = card.checklist.map((i) => {
        if (i.id === item || norm(i.text) === norm(item)) {
          found = true;
          return { ...i, done };
        }
        return i;
      });
      if (!found) throw new Error(`Item "${item}" não encontrado no checklist`);
      return updateCard(db, cardId, { checklist }, actor);
    },
  }),
  tool({
    name: 'move_card',
    description: 'Move um card para outra coluna — do mesmo quadro ou, com `board`, de outro quadro (as etiquetas são removidas). `index` 0 = topo; omitido = final.',
    shape: {
      cardId: z.string(),
      column: z.string().describe('id ou nome da coluna de destino'),
      board: z.string().optional().describe('quadro de destino (id ou nome); omitido = o mesmo'),
      index: z.number().int().min(0).optional(),
    },
    run: async ({ cardId, column, board, index }, { db, actor }) => {
      const card = await getCard(db, cardId);
      const { col } = await resolveColumn(db, board ?? card.boardId, column);
      return moveCard(db, cardId, { columnId: col.id, index }, actor);
    },
  }),
  tool({
    name: 'complete_card',
    description: 'Conclui um card movendo-o para a coluna marcada como "concluído" do quadro. Se for recorrente, a próxima ocorrência é criada.',
    shape: { cardId: z.string() },
    run: ({ cardId }, { db, actor }) => completeCard(db, cardId, actor),
  }),
  tool({
    name: 'get_my_day',
    description: 'Visão "Meu dia" de todos os quadros: atrasados, para hoje, em andamento, próximos 7 dias e concluídos hoje. Use para planejar o dia.',
    shape: {},
    run: async (_a, { db }) => {
      const d = await getMyDay(db);
      const brief = (list: typeof d.today) =>
        list.map((c) => ({ id: c.id, title: c.title, board: c.boardName, column: c.columnName, priority: c.priority, dueDate: c.dueDate, recurring: !!c.recurrence }));
      return { overdue: brief(d.overdue), today: brief(d.today), inProgress: brief(d.inProgress), upcoming: brief(d.upcoming), doneToday: brief(d.doneToday), stats: d.stats };
    },
  }),
  tool({
    name: 'delete_card',
    description: 'Exclui um card permanentemente. Prefira update_card com archived: true. Só use se o usuário pedir explicitamente para excluir.',
    shape: { cardId: z.string() },
    destructive: true,
    run: async ({ cardId }, { db, actor }) => {
      await deleteCard(db, cardId, actor);
      return { deleted: cardId };
    },
  }),
  tool({
    name: 'duplicate_card',
    description: 'Copia um card (com descrição e checklist), opcionalmente para outra coluna/quadro.',
    shape: { cardId: z.string(), board: z.string().optional(), column: z.string().optional(), title: z.string().optional() },
    run: async ({ cardId, board, column, title }, { db, actor }) => {
      const card = await getCard(db, cardId);
      const columnId = column ? (await resolveColumn(db, board ?? card.boardId, column)).col.id : undefined;
      return duplicateCard(db, cardId, { columnId, title }, actor);
    },
  }),
  tool({
    name: 'comment_card',
    description: 'Adiciona um comentário a um card (ex.: anotar progresso, uma dúvida ou um resumo do que você fez).',
    shape: { cardId: z.string(), content: z.string() },
    run: ({ cardId, content }, { db, actor }) => addComment(db, cardId, { content }, actor),
  }),
  tool({
    name: 'get_card',
    description: 'Lê um card completo: descrição, checklist, datas, etiquetas e comentários.',
    shape: { cardId: z.string() },
    run: async ({ cardId }, { db }) => {
      const card = await getCard(db, cardId);
      const [comments, files, relations] = await Promise.all([listComments(db, cardId), listAttachments(db, { cardId }), getCardRelations(db, cardId)]);
      return {
        ...card,
        blockedBy: relations.blockedBy,
        blocking: relations.blocking,
        isBlocked: relations.isBlocked,
        parent: relations.parent,
        subtasks: relations.subtasks,
        comments: comments.map(({ author, content, createdAt }) => ({ author, content, createdAt })),
        attachments: files.map(({ id, filename, mime, size }) => ({ id, filename, mime, size })),
      };
    },
  }),
  tool({
    name: 'read_attachment',
    description:
      'Lê um anexo de card ou documento (ids em get_card/read_document): texto de .txt/.md/.csv/.json, texto extraído de PDF, ou a imagem para análise visual.',
    shape: { attachmentId: z.string() },
    run: ({ attachmentId }, { db }) => readAttachmentForAgent(db, attachmentId),
  }),
  tool({
    name: 'search_cards',
    description: 'Busca cards em todos os quadros por texto, prioridade, prazo, concluídos recentemente (completedAfter) ou parados (staleDays). Por padrão ignora concluídos.',
    shape: {
      q: z.string().optional(),
      board: z.string().optional().describe('id ou nome do quadro'),
      priority: z.enum(priorities).optional(),
      dueBefore: dateArg.optional(),
      dueAfter: dateArg.optional(),
      overdue: z.boolean().optional(),
      includeCompleted: z.boolean().optional(),
      completedAfter: dateArg.optional().describe('concluídos a partir desta data (ex.: há 7 dias)'),
      staleDays: z.number().int().min(1).optional().describe('cards sem alteração há N dias'),
      limit: z.number().int().min(1).max(200).optional(),
    },
    run: async ({ board, ...rest }, { db }) => {
      const boardId = board ? await resolveBoardId(db, board) : undefined;
      return (await searchCards(db, { ...rest, boardId })).map((c) => ({ ...compactCard(c), board: c.boardName, column: c.columnName, completedAt: c.completedAt }));
    },
  }),
  tool({
    name: 'upcoming_deadlines',
    description: 'Agenda: cards com prazo nos próximos N dias (padrão 7), mais os atrasados.',
    shape: { days: z.number().int().min(1).max(365).optional() },
    run: async ({ days }, { db }) => {
      const until = new Date(Date.now() + (days ?? 7) * 86_400_000).toISOString();
      const now = Date.now();
      return (await searchCards(db, { dueBefore: until, limit: 200 }))
        .filter((c) => c.dueDate)
        .map((c) => ({ ...compactCard(c), board: c.boardName, column: c.columnName, overdue: new Date(c.dueDate!).getTime() < now }));
    },
  }),
  tool({
    name: 'create_label',
    description: 'Cria uma etiqueta (tag) num quadro.',
    shape: { board: z.string(), name: z.string(), color: z.string().optional().describe('#RRGGBB') },
    run: async ({ board, ...rest }, { db }) => createLabel(db, await resolveBoardId(db, board), rest),
  }),
  tool({
    name: 'recent_activity',
    description: 'Histórico recente de ações (do usuário e dos agentes) num quadro.',
    shape: { board: z.string(), limit: z.number().int().min(1).max(200).optional() },
    run: async ({ board, limit }, { db }) => listActivity(db, { boardId: await resolveBoardId(db, board), limit }),
  }),
  tool({
    name: 'get_dashboard',
    description:
      'Métricas de produtividade: concluídos x criados por semana, tempo médio por coluna, cards parados, atrasados, progresso das árvores e quem fez as ações. Use para revisões e para sugerir prioridades.',
    shape: {
      board: z.string().optional().describe('Nome ou id do quadro; omita para todos'),
      weeks: z.number().int().min(2).max(26).optional(),
      staleDays: z.number().int().min(1).max(90).optional().describe('Dias sem alteração para considerar parado (padrão 7)'),
    },
    run: async ({ board, weeks, staleDays }, { db }) =>
      getDashboard(db, { boardId: board ? await resolveBoardId(db, board) : null, weeks, staleDays }),
  }),
  tool({
    name: 'add_dependency',
    description: 'Marca que um card está bloqueado por outro (o bloqueador precisa ser concluído antes). Recusa ciclos.',
    shape: { cardId: z.string(), blockedByCardId: z.string() },
    run: ({ cardId, blockedByCardId }, { db, actor }) => addDependency(db, cardId, blockedByCardId, actor),
  }),
  tool({
    name: 'remove_dependency',
    description: 'Remove um bloqueio entre dois cards.',
    shape: { cardId: z.string(), blockedByCardId: z.string() },
    run: ({ cardId, blockedByCardId }, { db, actor }) => removeDependency(db, cardId, blockedByCardId, actor),
  }),
  tool({
    name: 'checklist_item_to_card',
    description:
      'Transforma um item do checklist em card (subtarefa) no mesmo quadro. Quando a subtarefa for concluída, o item é marcado no card pai.',
    shape: { cardId: z.string(), item: z.string().describe('id ou texto do item'), column: z.string().optional().describe('Coluna de destino (nome ou id)') },
    run: async ({ cardId, item, column }, { db, actor }) => {
      let columnId: string | undefined;
      if (column) {
        const card = await getCard(db, cardId);
        columnId = (await resolveColumn(db, card.boardId, column)).col.id;
      }
      return convertChecklistItem(db, cardId, item, { columnId }, actor);
    },
  }),
  tool({
    name: 'create_backup',
    description: 'Salva agora um backup completo do Flowdeck (data/backups). Use antes de mudanças grandes em massa.',
    shape: {},
    run: (_a, { db }) => runBackup(db, { reason: 'agente' }),
  }),
  tool({
    name: 'list_automations',
    description: 'Lista as automações (regras "quando → então") de um quadro, com descrição legível, se estão ativas e quantas vezes rodaram.',
    shape: { board: z.string() },
    run: async ({ board }, { db }) => {
      const rows = await listAutomations(db, await resolveBoardId(db, board));
      return Promise.all(
        rows.map(async (r) => ({ id: r.id, name: r.name, enabled: r.enabled, runCount: r.runCount, lastError: r.lastError, rule: await describeAutomation(db, r.trigger, r.actions) })),
      );
    },
  }),
  tool({
    name: 'create_automation',
    description:
      'Cria uma automação num quadro. Gatilhos (trigger.type): card_moved (column), card_created (column opcional), card_completed, label_added (label), checklist_completed. ' +
      'Ações (actions[].type): check_checklist, uncheck_checklist, complete, move_to_column (column), add_label (label), remove_label (label), set_priority (priority), set_due (days a partir de hoje), clear_due, add_comment (text). ' +
      'Colunas e etiquetas podem ser nome ou id. Ex.: ao mover para "Concluído" → check_checklist.',
    shape: {
      board: z.string(),
      name: z.string().optional(),
      trigger: z.object({ type: z.enum(['card_moved', 'card_created', 'card_completed', 'label_added', 'checklist_completed']), column: z.string().optional(), label: z.string().optional() }),
      actions: z
        .array(
          z.object({
            type: z.enum(['check_checklist', 'uncheck_checklist', 'complete', 'move_to_column', 'add_label', 'remove_label', 'set_priority', 'set_due', 'clear_due', 'add_comment']),
            column: z.string().optional(),
            label: z.string().optional(),
            priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).optional(),
            days: z.number().int().min(0).max(365).optional(),
            text: z.string().optional(),
          }),
        )
        .min(1),
    },
    run: async ({ board, name, trigger, actions }, { db, actor }) => {
      const detail = await getBoardDetail(db, await resolveBoardId(db, board));
      const colId = (ref?: string) => {
        if (!ref) throw new Error('Informe a coluna');
        const c = detail.columns.find((x) => x.id === ref || norm(x.name) === norm(ref));
        if (!c) throw new Error(`Coluna "${ref}" não existe. Colunas: ${detail.columns.map((x) => x.name).join(', ')}`);
        return c.id;
      };
      const labelId = (ref?: string) => {
        if (!ref) throw new Error('Informe a etiqueta');
        const l = detail.labels.find((x) => x.id === ref || norm(x.name) === norm(ref));
        if (!l) throw new Error(`Etiqueta "${ref}" não existe. Etiquetas: ${detail.labels.map((x) => x.name || x.color).join(', ') || '(nenhuma)'}`);
        return l.id;
      };
      const t =
        trigger.type === 'card_moved'
          ? { type: trigger.type, columnId: colId(trigger.column) }
          : trigger.type === 'card_created'
            ? { type: trigger.type, columnId: trigger.column ? colId(trigger.column) : null }
            : trigger.type === 'label_added'
              ? { type: trigger.type, labelId: labelId(trigger.label) }
              : { type: trigger.type };
      const acts = actions.map((a) => {
        if (a.type === 'move_to_column') return { type: a.type, columnId: colId(a.column) };
        if (a.type === 'add_label' || a.type === 'remove_label') return { type: a.type, labelId: labelId(a.label) };
        if (a.type === 'set_priority') return { type: a.type, priority: a.priority ?? 'medium' };
        if (a.type === 'set_due') return { type: a.type, days: a.days ?? 1 };
        if (a.type === 'add_comment') return { type: a.type, text: a.text ?? '' };
        return { type: a.type };
      });
      const row = await createAutomation(db, detail.id, { name, trigger: t as never, actions: acts as never }, actor);
      return { id: row.id, name: row.name, rule: await describeAutomation(db, row.trigger, row.actions) };
    },
  }),
  tool({
    name: 'update_automation',
    description: 'Ativa/desativa ou renomeia uma automação (id em list_automations).',
    shape: { automationId: z.string(), enabled: z.boolean().optional(), name: z.string().optional() },
    run: ({ automationId, enabled, name }, { db }) => updateAutomation(db, automationId, { enabled, name }),
  }),
  tool({
    name: 'delete_automation',
    description: 'Exclui uma automação.',
    destructive: true,
    shape: { automationId: z.string() },
    run: async ({ automationId }, { db }) => {
      await deleteAutomation(db, automationId);
      return { deleted: true };
    },
  }),
  tool({
    name: 'list_plan_trees',
    description: 'Lista as árvores de planos/caminhos com progresso.',
    shape: {},
    run: (_a, { db }) => listPlanTrees(db),
  }),
  tool({
    name: 'get_plan_tree',
    description: 'Retorna uma árvore de planos com nós e arestas.',
    shape: { treeId: z.string() },
    run: async ({ treeId }, { db }) => {
      const t = await getPlanTree(db, treeId);
      return {
        id: t.id,
        name: t.name,
        description: t.description,
        nodes: t.nodes.map((n) => ({ id: n.id, ...n.data })),
        edges: t.edges.map(({ source, target, label }) => ({ source, target, label })),
      };
    },
  }),
  tool({
    name: 'create_plan_tree',
    description:
      'Cria uma árvore de planos. Opcionalmente já com a estrutura completa em `outline` (nós raiz com filhos aninhados) — prefira isso a várias chamadas de add_plan_node.',
    shape: {
      name: z.string(),
      description: z.string().optional(),
      outline: z
        .array(
          z.object({
            label: z.string(),
            status: statusEnum.optional(),
            children: z.array(z.object({ label: z.string(), status: statusEnum.optional(), children: z.array(z.object({ label: z.string() })).optional() })).optional(),
          }),
        )
        .optional(),
    },
    run: async ({ outline, ...rest }, { db }) => {
      const tree = await createPlanTree(db, rest);
      type Item = { label: string; status?: 'todo' | 'doing' | 'done' | 'blocked'; children?: Item[] };
      const add = async (items: Item[] | undefined, parentId?: string) => {
        for (const it of items ?? []) {
          const { node } = await addPlanNode(db, tree.id, { label: it.label, status: it.status, parentId });
          await add(it.children, node.id);
        }
      };
      await add(outline as Item[] | undefined);
      const t = await getPlanTree(db, tree.id);
      return { id: t.id, name: t.name, nodes: t.nodes.length, url: `/plans/${t.id}` };
    },
  }),
  tool({
    name: 'add_plan_node',
    description: 'Adiciona um nó à árvore; com parentId vira filho desse nó. Pode ligar a um card.',
    shape: {
      treeId: z.string(),
      label: z.string(),
      parentId: z.string().optional(),
      status: statusEnum.optional(),
      notes: z.string().optional(),
      cardId: z.string().optional(),
    },
    run: async ({ treeId, ...rest }, { db }) => (await addPlanNode(db, treeId, rest)).node,
  }),
  tool({
    name: 'update_plan_node',
    description: 'Atualiza rótulo, status, notas ou card vinculado de um nó.',
    shape: {
      treeId: z.string(),
      nodeId: z.string(),
      label: z.string().optional(),
      status: statusEnum.optional(),
      notes: z.string().optional(),
      cardId: z.string().nullable().optional(),
    },
    run: async ({ treeId, nodeId, ...patch }, { db }) => {
      const t = await updatePlanNode(db, treeId, nodeId, patch);
      return { id: t.id, updatedNode: t.nodes.find((n) => n.id === nodeId) };
    },
  }),
  tool({
    name: 'list_drawings',
    description: 'Lista os desenhos (quadros brancos estilo Excalidraw).',
    shape: {},
    run: async (_a, { db }) => (await listDrawings(db)).map(({ id, name, updatedAt }) => ({ id, name, updatedAt })),
  }),
  tool({
    name: 'draw_flowchart',
    description:
      'Desenha um fluxograma (caixas ligadas por setas) num desenho. Etapas terminadas em "?" viram losangos de decisão. Sem `drawing`, cria um desenho novo com `title`.',
    shape: {
      steps: z.array(z.string()).min(2).max(30),
      direction: z.enum(['vertical', 'horizontal']).optional(),
      drawing: z.string().optional().describe('id ou nome de um desenho existente'),
      title: z.string().optional().describe('Nome do desenho novo'),
    },
    run: ({ steps, direction, drawing, title }, { db }) => appendToDrawing(db, drawing, title, (o) => flowchartSpecs(steps, direction ?? 'vertical', o)),
  }),
  tool({
    name: 'draw_mindmap',
    description: 'Desenha um mapa mental (centro + ramos + sub-itens) num desenho. Sem `drawing`, cria um novo com `title`.',
    shape: {
      center: z.string(),
      branches: z.array(z.object({ label: z.string(), children: z.array(z.string()).max(8).optional() })).min(1).max(10),
      drawing: z.string().optional(),
      title: z.string().optional(),
    },
    run: ({ center, branches, drawing, title }, { db }) =>
      appendToDrawing(db, drawing, title, (o) => mindmapSpecs(center, branches, { x: o.x + 500, y: o.y + 400 })),
  }),
  tool({
    name: 'draw_shapes',
    description:
      'Desenha formas livres (retângulo, elipse, losango, texto, seta) num desenho. Dê `ref` às formas e use from/to nas setas para ligá-las. Coordenadas são opcionais (posicionamento automático).',
    shape: {
      shapes: z.array(shapeSchema).min(1).max(100),
      drawing: z.string().optional(),
      title: z.string().optional(),
    },
    run: ({ shapes, drawing, title }, { db }) => appendToDrawing(db, drawing, title, () => shapes),
  }),
  tool({
    name: 'list_documents',
    description: 'Lista/busca documentos (projetos, esboços, anotações) por texto ou tag. Retorna título, tags e uma prévia.',
    shape: { q: z.string().optional(), tag: z.string().optional() },
    run: async (a, { db }) => (await listDocuments(db, a)).map(({ id, title, emoji, tags, pinned, excerpt, updatedAt }) => ({ id, title, emoji, tags, pinned, excerpt, updatedAt })),
  }),
  tool({
    name: 'read_document',
    description: 'Lê o conteúdo completo (Markdown) de um documento, por id ou título.',
    shape: { document: z.string().describe('id ou título') },
    run: async ({ document }, { db }) => {
      const d = await resolveDocument(db, document);
      const files = await listAttachments(db, { documentId: d.id });
      return { id: d.id, title: d.title, tags: d.tags, content: d.content, attachments: files.map(({ id, filename, mime, size }) => ({ id, filename, mime, size })), url: `/documents/${d.id}` };
    },
  }),
  tool({
    name: 'create_document',
    description: 'Cria um documento em Markdown (ex.: resumo de uma ideia, esboço de projeto, ata). Use títulos (#), listas e checklists (- [ ]).',
    shape: {
      title: z.string(),
      content: z.string().describe('Markdown'),
      emoji: z.string().optional(),
      tags: z.array(z.string()).optional(),
      board: z.string().optional().describe('Vincular a um quadro (id ou nome)'),
    },
    run: async ({ board, ...rest }, { db }) => {
      const d = await createDocument(db, { ...rest, boardId: board ? await resolveBoardId(db, board) : null });
      return { id: d.id, title: d.title, url: `/documents/${d.id}` };
    },
  }),
  tool({
    name: 'update_document',
    description: 'Atualiza um documento. Use `append` para acrescentar ao final sem apagar o conteúdo; `content` substitui tudo.',
    shape: {
      document: z.string().describe('id ou título'),
      title: z.string().optional(),
      content: z.string().optional(),
      append: z.string().optional(),
      tags: z.array(z.string()).optional(),
      pinned: z.boolean().optional(),
    },
    run: async ({ document, append, ...rest }, { db }) => {
      const d = await resolveDocument(db, document);
      const content = append ? `${rest.content ?? d.content}\n\n${append}`.trim() : rest.content;
      const u = await updateDocument(db, d.id, { ...rest, ...(content !== undefined ? { content } : {}) });
      return { id: u.id, title: u.title, url: `/documents/${u.id}` };
    },
  }),
];

/** Ferramentas podem devolver uma imagem (ex.: read_attachment) para modelos com visão. */
export type ToolImage = { mime: string; base64: string };
export function splitToolImage(result: unknown): { data: unknown; image: ToolImage | null } {
  if (result && typeof result === 'object' && '__image' in result) {
    const { __image, ...rest } = result as { __image: ToolImage } & Record<string, unknown>;
    return { data: { ...rest, image: 'imagem anexada a seguir para análise visual' }, image: __image };
  }
  return { data: result, image: null };
}

export const agentToolMap = new Map(agentTools.map((t) => [t.name, t]));

/** JSON Schema de entrada (para provedores de LLM com tool use). */
export function toolJsonSchema(t: AgentTool): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(z.object(t.shape)) as Record<string, unknown>;
  return schema;
}

/** Rótulos e grupos para a interface (menu de ferramentas dos agentes). */
export const TOOL_META: Record<string, { label: string; group: 'Quadros' | 'Cards' | 'Árvores' | 'Desenhos' | 'Documentos'; destructive?: boolean }> = {
  global_search: { label: 'Buscar em tudo', group: 'Quadros' },
  list_boards: { label: 'Listar quadros', group: 'Quadros' },
  get_board: { label: 'Ler quadro', group: 'Quadros' },
  create_board: { label: 'Criar quadro', group: 'Quadros' },
  update_board: { label: 'Personalizar quadro (cor/fundo)', group: 'Quadros' },
  create_column: { label: 'Criar coluna', group: 'Quadros' },
  create_label: { label: 'Criar etiqueta', group: 'Quadros' },
  get_dashboard: { label: 'Ver métricas do painel', group: 'Quadros' },
  add_dependency: { label: 'Criar bloqueios entre cards', group: 'Cards' },
  remove_dependency: { label: 'Remover bloqueios', group: 'Cards' },
  checklist_item_to_card: { label: 'Transformar item em subtarefa', group: 'Cards' },
  create_backup: { label: 'Fazer backup', group: 'Quadros' },
  list_automations: { label: 'Ver automações', group: 'Quadros' },
  create_automation: { label: 'Criar automações', group: 'Quadros' },
  update_automation: { label: 'Ativar/desativar automações', group: 'Quadros' },
  delete_automation: { label: 'Excluir automações', group: 'Quadros', destructive: true },
  recent_activity: { label: 'Ver histórico', group: 'Quadros' },
  create_card: { label: 'Criar card', group: 'Cards' },
  update_card: { label: 'Editar card', group: 'Cards' },
  get_card: { label: 'Ler card', group: 'Cards' },
  read_attachment: { label: 'Ler anexo (texto, PDF, imagem)', group: 'Cards' },
  comment_card: { label: 'Comentar em card', group: 'Cards' },
  duplicate_card: { label: 'Copiar card', group: 'Cards' },
  toggle_checklist_item: { label: 'Marcar checklist', group: 'Cards' },
  move_card: { label: 'Mover card', group: 'Cards' },
  complete_card: { label: 'Concluir card', group: 'Cards' },
  delete_card: { label: 'Excluir card', group: 'Cards', destructive: true },
  search_cards: { label: 'Buscar cards', group: 'Cards' },
  upcoming_deadlines: { label: 'Consultar prazos', group: 'Cards' },
  get_my_day: { label: 'Ver Meu dia', group: 'Cards' },
  list_plan_trees: { label: 'Listar árvores', group: 'Árvores' },
  get_plan_tree: { label: 'Ler árvore', group: 'Árvores' },
  create_plan_tree: { label: 'Criar árvore', group: 'Árvores' },
  add_plan_node: { label: 'Adicionar etapa', group: 'Árvores' },
  update_plan_node: { label: 'Editar etapa', group: 'Árvores' },
  list_drawings: { label: 'Listar desenhos', group: 'Desenhos' },
  draw_flowchart: { label: 'Desenhar fluxograma', group: 'Desenhos' },
  draw_mindmap: { label: 'Desenhar mapa mental', group: 'Desenhos' },
  draw_shapes: { label: 'Desenhar formas', group: 'Desenhos' },
  list_documents: { label: 'Buscar documentos', group: 'Documentos' },
  read_document: { label: 'Ler documento', group: 'Documentos' },
  create_document: { label: 'Criar documento', group: 'Documentos' },
  update_document: { label: 'Editar documento', group: 'Documentos' },
};

export function toolCatalog() {
  return agentTools.map((t) => ({ name: t.name, description: t.description, ...(TOOL_META[t.name] ?? { label: t.name, group: 'Cards' as const }) }));
}
