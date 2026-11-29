import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'cor deve estar no formato #RRGGBB');
const dateInput = z
  .union([z.iso.datetime({ offset: true }), z.iso.date(), z.null()])
  // Data sem hora vira meio-dia UTC: mantém o mesmo dia do calendário em fusos de -11h a +11h (ex.: Manaus)
  .transform((v) => (v === null ? null : new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v)));

/** Booleano vindo de query string ("true"/"false") ou JSON. `z.coerce.boolean` trataria "false" como true. */
export const queryBool = z.preprocess(
  (v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : v),
  z.boolean(),
);

export const priorities = ['none', 'low', 'medium', 'high', 'urgent'] as const;
export const prioritySchema = z.enum(priorities);

export const createBoardSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(5000).optional(),
  color: hexColor.optional(),
  icon: z.string().max(40).optional(),
  background: z
    .string()
    .max(2000)
    .refine((v) => v === '' || /^#[0-9a-fA-F]{6}$/.test(v) || /^grad:[a-z-]+$/.test(v) || /^https?:\/\//.test(v), 'fundo inválido')
    .optional(),
  /** Colunas iniciais; padrão: A fazer / Fazendo / Concluído */
  columns: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
});
export const updateBoardSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  background: z
    .string()
    .max(2000)
    .refine((v) => v === '' || /^#[0-9a-fA-F]{6}$/.test(v) || /^grad:[a-z-]+$/.test(v) || /^https?:\/\//.test(v), 'fundo inválido')
    .optional(),
  description: z.string().max(5000).optional(),
  color: hexColor.optional(),
  icon: z.string().max(40).optional(),
  archived: z.boolean().optional(),
});

export const createColumnSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: hexColor.optional(),
  wipLimit: z.number().int().positive().nullable().optional(),
  isDone: z.boolean().optional(),
  index: z.number().int().min(0).optional(),
});
export const updateColumnSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: hexColor.optional(),
  wipLimit: z.number().int().positive().nullable().optional(),
  isDone: z.boolean().optional(),
});
export const moveColumnSchema = z.object({ index: z.number().int().min(0) });

export const checklistItemSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(500),
  done: z.boolean(),
  /** Item convertido em card (subtarefa) */
  cardId: z.uuid().nullable().optional(),
});

export const recurrenceSchema = z
  .object({
    freq: z.enum(['daily', 'weekdays', 'weekly', 'monthly', 'interval']),
    interval: z.number().int().min(1).max(365).optional(),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    until: z.union([z.iso.date(), z.iso.datetime({ offset: true })]).nullable().optional(),
  })
  .refine((r) => r.freq !== 'weekly' || (r.weekdays?.length ?? 0) > 0, 'escolha ao menos um dia da semana');

export const createCardSchema = z.object({
  recurrence: recurrenceSchema.nullable().optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(20000).optional(),
  priority: prioritySchema.optional(),
  color: hexColor.nullable().optional(),
  startDate: dateInput.optional(),
  dueDate: dateInput.optional(),
  checklist: z.array(checklistItemSchema).max(200).optional(),
  labelIds: z.array(z.uuid()).max(50).optional(),
  index: z.number().int().min(0).optional(),
});
export const updateCardSchema = z.object({
  recurrence: recurrenceSchema.nullable().optional(),
  coverAttachmentId: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().max(20000).optional(),
  priority: prioritySchema.optional(),
  color: hexColor.nullable().optional(),
  startDate: dateInput.optional(),
  dueDate: dateInput.optional(),
  checklist: z.array(checklistItemSchema).max(200).optional(),
  labelIds: z.array(z.uuid()).max(50).optional(),
  archived: z.boolean().optional(),
});
export const moveCardSchema = z.object({
  columnId: z.uuid(),
  index: z.number().int().min(0).optional(),
});

export const cardQuerySchema = z.object({
  boardId: z.uuid().optional(),
  q: z.string().max(200).optional(),
  priority: prioritySchema.optional(),
  dueBefore: dateInput.optional(),
  dueAfter: dateInput.optional(),
  overdue: queryBool.optional(),
  includeCompleted: queryBool.optional(),
  includeArchived: queryBool.optional(),
  /** concluídos a partir desta data (implica incluir concluídos) */
  completedAfter: dateInput.optional(),
  /** sem alterações há N dias (cards parados) */
  staleDays: z.coerce.number().int().min(1).max(365).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: hexColor.optional(),
});
export const updateLabelSchema = createLabelSchema.partial();

export const createDrawingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  boardId: z.uuid().nullable().optional(),
  scene: z.record(z.string(), z.unknown()).optional(),
});
export const updateDrawingSchema = createDrawingSchema.partial();

const planNodeSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.string().max(40).optional(),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string().max(300),
    notes: z.string().max(5000).optional(),
    status: z.enum(['todo', 'doing', 'done', 'blocked']),
    cardId: z.uuid().nullable().optional(),
    color: hexColor.optional(),
  }),
});
const planEdgeSchema = z.object({
  id: z.string().min(1).max(140),
  source: z.string().min(1).max(64),
  target: z.string().min(1).max(64),
  label: z.string().max(120).optional(),
});
export const createPlanTreeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(5000).optional(),
  boardId: z.uuid().nullable().optional(),
  nodes: z.array(planNodeSchema).max(2000).optional(),
  edges: z.array(planEdgeSchema).max(4000).optional(),
});
export const updatePlanTreeSchema = createPlanTreeSchema.partial();

export const uuidParam = z.object({ id: z.uuid() });

export type CreateBoardInput = z.input<typeof createBoardSchema>;
export type UpdateBoardInput = z.input<typeof updateBoardSchema>;
export type CreateColumnInput = z.input<typeof createColumnSchema>;
export type UpdateColumnInput = z.input<typeof updateColumnSchema>;
export type CreateCardInput = z.input<typeof createCardSchema>;
export type UpdateCardInput = z.input<typeof updateCardSchema>;
export type MoveCardInput = z.input<typeof moveCardSchema>;
export type CardQuery = z.input<typeof cardQuerySchema>;
export type CreateLabelInput = z.input<typeof createLabelSchema>;
export type CreateDrawingInput = z.input<typeof createDrawingSchema>;
export type UpdateDrawingInput = z.input<typeof updateDrawingSchema>;
export type CreatePlanTreeInput = z.input<typeof createPlanTreeSchema>;
export type UpdatePlanTreeInput = z.input<typeof updatePlanTreeSchema>;

export const createConversationSchema = z.object({ title: z.string().trim().min(1).max(200).optional(), agentId: z.uuid().nullable().optional() });
export const updateConversationSchema = z.object({ title: z.string().trim().min(1).max(200).optional(), agentId: z.uuid().nullable().optional() });

export const llmProviderIds = ['anthropic', 'ollama', 'openai'] as const;
export const llmProviderSchema = z.enum(llmProviderIds);
const optionalUrl = z.url({ protocol: /^https?$/ }).max(300);
/** `apiKey`: omitido = mantém; '' = remove. */
export const llmSettingsSchema = z.object({
  defaultProvider: llmProviderSchema.optional(),
  anthropic: z.object({ apiKey: z.string().max(300).optional(), model: z.string().max(100).optional() }).optional(),
  ollama: z.object({ baseUrl: optionalUrl.optional(), model: z.string().max(100).optional() }).optional(),
  openai: z.object({ baseUrl: optionalUrl.optional(), apiKey: z.string().max(300).optional(), model: z.string().max(100).optional() }).optional(),
});

export const agentInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().max(300).optional(),
  color: hexColor.optional(),
  emoji: z.string().max(8).optional(),
  provider: llmProviderSchema.nullable().optional(),
  model: z.string().max(100).nullable().optional(),
  instructions: z.string().max(8000).optional(),
  tools: z.array(z.string().max(60)).max(100).optional(),
  isDefault: z.boolean().optional(),
  confirmMode: z.enum(['destructive', 'writes', 'never']).optional(),
});
export const agentUpdateSchema = agentInputSchema.partial();
export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
  timezone: z.string().max(64).optional(),
});

const tagList = z.array(z.string().trim().min(1).max(40)).max(20);
export const createDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  emoji: z.string().max(8).optional(),
  content: z.string().max(500_000).optional(),
  tags: tagList.optional(),
  pinned: z.boolean().optional(),
  boardId: z.uuid().nullable().optional(),
});
export const updateDocumentSchema = createDocumentSchema.partial();
export const documentQuerySchema = z.object({
  q: z.string().max(200).optional(),
  tag: z.string().max(40).optional(),
  boardId: z.uuid().optional(),
});

export const commentSchema = z.object({ content: z.string().trim().min(1).max(10_000) });

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'horário no formato HH:MM');
export const routineScheduleSchema = z
  .object({ freq: z.enum(['daily', 'weekdays', 'weekly']), weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(), time: hhmm })
  .refine((s) => s.freq !== 'weekly' || (s.weekdays?.length ?? 0) > 0, 'escolha ao menos um dia da semana');
export const routineInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  agentId: z.uuid().nullable().optional(),
  prompt: z.string().trim().min(1).max(8000),
  schedule: routineScheduleSchema,
  output: z.enum(['document', 'conversation']).optional(),
  enabled: z.boolean().optional(),
});
export const routineUpdateSchema = routineInputSchema.partial();
