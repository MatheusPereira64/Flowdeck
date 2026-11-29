import { relations, sql } from 'drizzle-orm';
import type { Recurrence } from './recurrence.js';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const priorityEnum = pgEnum('priority', ['none', 'low', 'medium', 'high', 'urgent']);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export type ChecklistItem = { id: string; text: string; done: boolean; cardId?: string | null };

export const boards = pgTable('boards', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  color: text('color').notNull().default('#6366f1'),
  icon: text('icon').notNull().default('layout'),
  /** Fundo do quadro: '' (padrão), preset ('grad:ocean'), cor ('#0ea5e9') ou URL de imagem */
  background: text('background').notNull().default(''),
  position: doublePrecision('position').notNull().default(0),
  archived: boolean('archived').notNull().default(false),
  ...timestamps,
});

export const columns = pgTable(
  'columns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#64748b'),
    position: doublePrecision('position').notNull(),
    wipLimit: integer('wip_limit'),
    /** Coluna que representa "concluído": cards movidos para cá recebem completedAt. */
    isDone: boolean('is_done').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('columns_board_idx').on(t.boardId, t.position)],
);

export const cards = pgTable(
  'cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    columnId: uuid('column_id')
      .notNull()
      .references(() => columns.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: priorityEnum('priority').notNull().default('none'),
    color: text('color'),
    startDate: timestamp('start_date', { withTimezone: true }),
    dueDate: timestamp('due_date', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    checklist: jsonb('checklist').$type<ChecklistItem[]>().notNull().default(sql`'[]'::jsonb`),
    /** Regra de repetição; ao concluir, gera a próxima ocorrência */
    recurrence: jsonb('recurrence').$type<Recurrence>(),
    /** Agrupa as ocorrências de um card recorrente */
    seriesId: uuid('series_id'),
    /** true quando a próxima ocorrência já foi criada (evita duplicar ao reabrir/concluir) */
    recurrenceSpawned: boolean('recurrence_spawned').notNull().default(false),
    /** Imagem anexada usada como capa (estilo Trello) */
    coverAttachmentId: uuid('cover_attachment_id'),
    /** Card de origem quando este card nasceu de um item de checklist (subtarefa) */
    parentCardId: uuid('parent_card_id'),
    position: doublePrecision('position').notNull(),
    archived: boolean('archived').notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index('cards_column_idx').on(t.columnId, t.position),
    index('cards_due_idx').on(t.dueDate),
  ],
);

export const labels = pgTable(
  'labels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#22c55e'),
  },
  (t) => [index('labels_board_idx').on(t.boardId)],
);

export const cardLabels = pgTable(
  'card_labels',
  {
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    labelId: uuid('label_id')
      .notNull()
      .references(() => labels.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.labelId] })],
);

export type AutomationTrigger =
  | { type: 'card_moved'; columnId: string }
  | { type: 'card_created'; columnId?: string | null }
  | { type: 'card_completed' }
  | { type: 'label_added'; labelId: string }
  | { type: 'checklist_completed' };
export type AutomationAction =
  | { type: 'check_checklist' }
  | { type: 'uncheck_checklist' }
  | { type: 'complete' }
  | { type: 'move_to_column'; columnId: string }
  | { type: 'add_label'; labelId: string }
  | { type: 'remove_label'; labelId: string }
  | { type: 'set_priority'; priority: 'none' | 'low' | 'medium' | 'high' | 'urgent' }
  | { type: 'set_due'; days: number }
  | { type: 'clear_due' }
  | { type: 'add_comment'; text: string };

/** Regras "quando → então" de um quadro. */
export const automations = pgTable(
  'automations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    trigger: jsonb('trigger').$type<AutomationTrigger>().notNull(),
    actions: jsonb('actions').$type<AutomationAction[]>().notNull(),
    runCount: integer('run_count').notNull().default(0),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastError: text('last_error'),
    ...timestamps,
  },
  (t) => [index('automations_board_idx').on(t.boardId)],
);

/** Anexos de cards e documentos. O arquivo fica no disco (data/attachments/<id>). */
export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cardId: uuid('card_id').references(() => cards.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id').references(() => documents.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('attachments_card_idx').on(t.cardId), index('attachments_document_idx').on(t.documentId)],
);

/** "Card X está bloqueado por Y" (Y precisa ser concluído antes de X). */
export const cardDependencies = pgTable(
  'card_dependencies',
  {
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    blockedById: uuid('blocked_by_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.blockedById] }), index('card_deps_blocker_idx').on(t.blockedById)],
);

/** Comentários dos cards (do usuário ou de agentes). */
export const cardComments = pgTable(
  'card_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    author: text('author').notNull().default('user'),
    content: text('content').notNull(),
    ...timestamps,
  },
  (t) => [index('card_comments_card_idx').on(t.cardId, t.createdAt)],
);

/** Cena do Excalidraw (elements/appState/files) salva como JSON. */
export const drawings = pgTable('drawings', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  boardId: uuid('board_id').references(() => boards.id, { onDelete: 'set null' }),
  scene: jsonb('scene').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  ...timestamps,
});

/** Documentos: projetos, esboços e anotações em Markdown. */
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    emoji: text('emoji').notNull().default('📄'),
    content: text('content').notNull().default(''),
    tags: jsonb('tags').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    pinned: boolean('pinned').notNull().default(false),
    boardId: uuid('board_id').references(() => boards.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('documents_updated_idx').on(t.updatedAt)],
);

export type PlanNodeStatus = 'todo' | 'doing' | 'done' | 'blocked';
export type PlanNode = {
  id: string;
  position: { x: number; y: number };
  data: { label: string; notes?: string; status: PlanNodeStatus; cardId?: string | null; color?: string };
  type?: string;
};
export type PlanEdge = { id: string; source: string; target: string; label?: string };

/** Árvores de planos/caminhos (grafo do React Flow). */
export const planTrees = pgTable('plan_trees', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  boardId: uuid('board_id').references(() => boards.id, { onDelete: 'set null' }),
  nodes: jsonb('nodes').$type<PlanNode[]>().notNull().default(sql`'[]'::jsonb`),
  edges: jsonb('edges').$type<PlanEdge[]>().notNull().default(sql`'[]'::jsonb`),
  ...timestamps,
});

/** Histórico de ações (útil para auditar o que os agentes fizeram). */
export const activity = pgTable(
  'activity',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    boardId: uuid('board_id').references(() => boards.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id'),
    actor: text('actor').notNull().default('user'),
    action: text('action').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('activity_board_idx').on(t.boardId, t.createdAt)],
);

export type ActionStatus = 'pending' | 'confirmed' | 'rejected' | 'failed';
export type ToolCallLog = {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  /** Ação que aguardou confirmação do usuário */
  actionId?: string;
};
export type ConfirmMode = 'destructive' | 'writes' | 'never';

export type LlmProviderId = 'anthropic' | 'ollama' | 'openai';

/** Perfis de agente: modelo, instruções e ferramentas permitidas. */
export const agents = pgTable('agents', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  color: text('color').notNull().default('#6366f1'),
  emoji: text('emoji').notNull().default('🤖'),
  /** null = usa a conexão padrão */
  provider: text('provider').$type<LlmProviderId>(),
  /** null = usa o modelo padrão da conexão */
  model: text('model'),
  instructions: text('instructions').notNull().default(''),
  /** Ferramentas permitidas; vazio = todas */
  tools: jsonb('tools').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  isDefault: boolean('is_default').notNull().default(false),
  /** Quando pedir confirmação antes de agir: só destrutivas, qualquer alteração ou nunca */
  confirmMode: text('confirm_mode').$type<ConfirmMode>().notNull().default('destructive'),
  ...timestamps,
});

/** Configurações do app (chave → JSON). Ex.: 'llm' com as conexões de IA. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type RoutineSchedule = { freq: 'daily' | 'weekdays' | 'weekly'; weekdays?: number[]; time: string };

/** Rotinas de agente: um prompt executado automaticamente num horário (ex.: revisão semanal). */
export const agentRoutines = pgTable('agent_routines', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  prompt: text('prompt').notNull(),
  schedule: jsonb('schedule').$type<RoutineSchedule>().notNull(),
  /** 'document' salva o resultado em Documentos; 'conversation' deixa só a conversa */
  output: text('output').$type<'document' | 'conversation'>().notNull().default('document'),
  enabled: boolean('enabled').notNull().default(true),
  nextRunAt: timestamp('next_run_at', { withTimezone: true }),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  lastStatus: text('last_status').$type<'ok' | 'error' | 'running'>(),
  lastMessage: text('last_message'),
  lastConversationId: uuid('last_conversation_id'),
  lastDocumentId: uuid('last_document_id'),
  ...timestamps,
});

export const chatConversations = pgTable('chat_conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull().default('Nova conversa'),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  ...timestamps,
});

/** Ações propostas por agentes que aguardam confirmação do usuário. */
export const pendingActions = pgTable(
  'pending_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => chatConversations.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    args: jsonb('args').$type<Record<string, unknown>>().notNull(),
    actor: text('actor').notNull(),
    status: text('status').$type<ActionStatus>().notNull().default('pending'),
    result: text('result'),
    ...timestamps,
  },
  (t) => [index('pending_actions_conv_idx').on(t.conversationId)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => chatConversations.id, { onDelete: 'cascade' }),
    role: text('role').$type<'user' | 'assistant'>().notNull(),
    content: text('content').notNull(),
    toolCalls: jsonb('tool_calls').$type<ToolCallLog[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('chat_messages_conv_idx').on(t.conversationId, t.createdAt)],
);

export const boardsRelations = relations(boards, ({ many }) => ({
  columns: many(columns),
  cards: many(cards),
  labels: many(labels),
}));
export const columnsRelations = relations(columns, ({ one, many }) => ({
  board: one(boards, { fields: [columns.boardId], references: [boards.id] }),
  cards: many(cards),
}));
export const cardsRelations = relations(cards, ({ one, many }) => ({
  board: one(boards, { fields: [cards.boardId], references: [boards.id] }),
  column: one(columns, { fields: [cards.columnId], references: [columns.id] }),
  cardLabels: many(cardLabels),
}));
export const labelsRelations = relations(labels, ({ one, many }) => ({
  board: one(boards, { fields: [labels.boardId], references: [boards.id] }),
  cardLabels: many(cardLabels),
}));
export const cardLabelsRelations = relations(cardLabels, ({ one }) => ({
  card: one(cards, { fields: [cardLabels.cardId], references: [cards.id] }),
  label: one(labels, { fields: [cardLabels.labelId], references: [labels.id] }),
}));
