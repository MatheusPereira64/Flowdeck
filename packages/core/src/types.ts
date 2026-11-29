/**
 * Tipos de domínio compartilhados com o front-end (importar com `import type`).
 * Datas chegam como string ISO via JSON.
 */
import type { InferSelectModel } from 'drizzle-orm';
import type * as s from './schema.js';

type Jsonify<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K] };

export type Priority = 'none' | 'low' | 'medium' | 'high' | 'urgent';
export type { ChecklistItem, PlanEdge, PlanNode, PlanNodeStatus } from './schema.js';
export type { Recurrence, RecurrenceFreq } from './recurrence.js';

export type Board = Jsonify<InferSelectModel<typeof s.boards>>;
export type Column = Jsonify<InferSelectModel<typeof s.columns>>;
export type Card = Jsonify<InferSelectModel<typeof s.cards>> & { labelIds: string[] };
export type Label = InferSelectModel<typeof s.labels>;
export type Drawing = Jsonify<InferSelectModel<typeof s.drawings>>;
export type DrawingSummary = Omit<Drawing, 'scene'>;
export type PlanTree = Jsonify<InferSelectModel<typeof s.planTrees>>;
export type PlanTreeSummary = Omit<PlanTree, 'nodes' | 'edges'> & { nodeCount: number; doneCount: number };
export type Attachment = Jsonify<InferSelectModel<typeof s.attachments>>;
export type Automation = Jsonify<InferSelectModel<typeof s.automations>>;
export type { AutomationAction, AutomationTrigger } from './schema.js';
export type { CardRef } from './services/dependencies.js';
export type CardRelations = Awaited<ReturnType<typeof import('./services/dependencies.js').getCardRelations>>;
export type CardComment = Jsonify<InferSelectModel<typeof s.cardComments>>;
export type Document = Jsonify<InferSelectModel<typeof s.documents>>;
export type DocumentSummary = Omit<Document, 'content'> & { excerpt: string };
export type AgentRoutine = Jsonify<InferSelectModel<typeof s.agentRoutines>>;
export type { RoutineSchedule } from './schema.js';
export type Agent = Jsonify<InferSelectModel<typeof s.agents>>;
export type { LlmProviderId } from './schema.js';
export type ChatConversation = Jsonify<InferSelectModel<typeof s.chatConversations>>;
export type ChatMessage = Jsonify<InferSelectModel<typeof s.chatMessages>>;
export type { ActionStatus, ConfirmMode, ToolCallLog } from './schema.js';
export type PendingAction = Jsonify<InferSelectModel<typeof s.pendingActions>>;
export type Activity = Jsonify<InferSelectModel<typeof s.activity>>;

export type BoardDetail = Board & {
  labels: Label[];
  dependencies: { cardId: string; blockedById: string }[];
  columns: (Column & { cards: (Card & { attachmentCount: number; commentCount: number; blockedBy: number })[] })[];
};
export type CardSearchResult = Omit<Card, 'labelIds'> & { columnName: string; boardName: string; boardColor: string };
export type { Dashboard } from './services/dashboard.js';
