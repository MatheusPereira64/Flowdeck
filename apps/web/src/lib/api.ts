import type {
  Activity,
  Attachment,
  Automation,
  CardRelations,
  AutomationAction,
  AutomationTrigger,
  Dashboard,
  Agent,
  AgentRoutine,
  RoutineSchedule,
  LlmProviderId,
  PendingAction,
  Board,
  BoardDetail,
  Card,
  CardSearchResult,
  CardComment,
  ChatConversation,
  ChatMessage,
  Document,
  DocumentSummary,
  Column,
  Drawing,
  DrawingSummary,
  Label,
  PlanTree,
  PlanTreeSummary,
} from '@kanban/core/types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.status === 401 && (data as { code?: string } | null)?.code) {
    // Acesso pela rede sem login: a tela de login assume (AuthGate)
    window.dispatchEvent(new CustomEvent('flowdeck:auth', { detail: (data as { code: string }).code }));
  }
  if (!res.ok) {
    const msg =
      (data as { message?: string } | null)?.message ??
      ((data as { error?: string } | null)?.error === 'ValidationError' ? 'Dados inválidos' : res.statusText);
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

const get = <T,>(p: string) => request<T>('GET', p);
const post = <T,>(p: string, b?: unknown) => request<T>('POST', p, b ?? {});
const patch = <T,>(p: string, b: unknown) => request<T>('PATCH', p, b);
const put = <T,>(p: string, b: unknown) => request<T>('PUT', p, b);
const del = (p: string) => request<void>('DELETE', p);

async function upload(path: string, file: File): Promise<Attachment> {
  const form = new FormData();
  form.append('file', file, file.name);
  const res = await fetch(`/api${path}`, { method: 'POST', body: form });
  const body = await res.json().catch(() => undefined);
  if (!res.ok) throw new ApiError(res.status, (body as { message?: string })?.message ?? `Falha no upload (${res.status})`, body);
  return body as Attachment;
}

export const MAX_UPLOAD_MB = 25;
export const attachmentUrl = (id: string, download = false) => `/api/attachments/${id}/file${download ? '?download=1' : ''}`;
export const isImageMime = (mime: string) => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(mime);

export type MyDayItem = Omit<Card, 'labelIds'> & { columnName: string; boardName: string; boardColor: string; labels: { name: string; color: string }[] };
export type MyDay = {
  date: string;
  overdue: MyDayItem[];
  today: MyDayItem[];
  inProgress: MyDayItem[];
  upcoming: MyDayItem[];
  doneToday: MyDayItem[];
  stats: { planned: number; done: number };
};
export type RoutineInput = { name: string; agentId?: string | null; prompt: string; schedule: RoutineSchedule; output?: 'document' | 'conversation'; enabled?: boolean };
export type RoutineTemplate = { key: string; name: string; prompt: string; schedule: RoutineSchedule; output: 'document' | 'conversation'; scheduleText: string };
export type StreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_end'; id: string; name: string; ok: boolean; summary: string; actionId?: string };
export type SearchHit = {
  type: 'card' | 'document' | 'board' | 'plan' | 'drawing' | 'conversation';
  id: string;
  title: string;
  subtitle: string;
  snippet: string | null;
  href: string;
  color?: string;
  emoji?: string;
  done?: boolean;
};
export type CardTemplate = { id: string; name: string; title: string; description: string; priority: Card['priority']; color: string | null; checklist: Card['checklist']; createdAt: string };
export type ToolInfo = { name: string; description: string; label: string; group: string; destructive?: boolean };
export type AgentInput = Partial<Pick<Agent, 'description' | 'color' | 'emoji' | 'provider' | 'model' | 'instructions' | 'tools' | 'isDefault' | 'confirmMode'>> & { name: string };
type KeyView = { hasKey: boolean; keyPreview: string | null; keySource: 'app' | 'env' | null };
export type LlmSettingsView = {
  defaultProvider: LlmProviderId;
  anthropic: { model: string } & KeyView;
  ollama: { baseUrl: string; model: string };
  openai: { baseUrl: string; model: string } & KeyView;
  configuredInApp: boolean;
};
export type LlmSettingsInput = {
  defaultProvider?: LlmProviderId;
  anthropic?: { apiKey?: string; model?: string };
  ollama?: { baseUrl?: string; model?: string };
  openai?: { baseUrl?: string; apiKey?: string; model?: string };
};
export type McpInfo = {
  platform: string;
  serverPath: string;
  built: boolean;
  buildCommand: string;
  desktopConfig: string;
  desktopConfigPath: string;
  claudeCodeCommand: string;
};

export type CardPatch = Partial<
  Pick<Card, 'title' | 'description' | 'priority' | 'color' | 'startDate' | 'dueDate' | 'checklist' | 'labelIds' | 'archived' | 'recurrence' | 'coverAttachmentId'>
>;

export type AutomationWithRule = Automation & { rule: string };
export type BackupFile = { name: string; size: number; createdAt: string };
export type BackupSettings = { enabled: boolean; intervalHours: number; keep: number; includeSecrets: boolean };
export type RestoreResult = { counts: Record<string, number>; restoredFiles: number; safetyBackup: string; exportedAt: string };
export type AuthStatus = {
  passwordSet: boolean;
  requireLocal: boolean;
  local: boolean;
  authenticated: boolean;
  allowed: boolean;
  reason: 'login' | 'no-password' | null;
  lanAddresses: string[];
  apiHost: string;
};
export const api = {
  auth: {
    status: () => get<AuthStatus>('/auth/status'),
    login: (password: string) => post<{ ok: true }>('/auth/login', { password }),
    logout: () => post<{ ok: true }>('/auth/logout', {}),
    setPassword: (next: string, current?: string) => put<{ ok: true }>('/auth/password', { next, current }),
    removePassword: (current: string) => request<{ ok: true }>('DELETE', '/auth/password', { current }),
    setRequireLocal: (requireLocal: boolean) => put<{ ok: true }>('/auth/require-local', { requireLocal }),
    revoke: () => post<{ ok: true }>('/auth/revoke', {}),
  },
  backups: {
    list: () => get<{ files: BackupFile[]; settings: BackupSettings; state: { lastRunAt?: string; lastFile?: string; reason?: string } | null }>('/backups'),
    run: () => post<{ name: string; size: number }>('/backups', {}),
    saveSettings: (s: Partial<BackupSettings>) => request<BackupSettings>('PUT', '/backups/settings', s),
    restoreSaved: (name: string) => post<RestoreResult>(`/backups/${encodeURIComponent(name)}/restore`, {}),
    restoreFile: async (file: File): Promise<RestoreResult> => {
      const form = new FormData();
      form.append('file', file, file.name);
      const res = await fetch('/api/backup/restore', { method: 'POST', body: form });
      const body = await res.json().catch(() => undefined);
      if (!res.ok) throw new ApiError(res.status, (body as { message?: string })?.message ?? `Falha (${res.status})`, body);
      return body as RestoreResult;
    },
    exportUrl: (o: { secrets?: boolean; files?: boolean } = {}) => `/api/backup/export?secrets=${o.secrets ? 1 : 0}&files=${o.files === false ? 0 : 1}`,
    fileUrl: (name: string) => `/api/backups/${encodeURIComponent(name)}`,
  },
  relations: {
    get: (cardId: string) => get<CardRelations>(`/cards/${cardId}/relations`),
    addBlocker: (cardId: string, blockedById: string) => post<CardRelations>(`/cards/${cardId}/dependencies`, { blockedById }),
    removeBlocker: (cardId: string, blockedById: string) => request<CardRelations>('DELETE', `/cards/${cardId}/dependencies/${blockedById}`),
    convertItem: (cardId: string, itemId: string, columnId?: string) => post<Card>(`/cards/${cardId}/checklist/${encodeURIComponent(itemId)}/convert`, { columnId }),
  },
  automations: {
    list: (boardId: string) => get<AutomationWithRule[]>(`/boards/${boardId}/automations`),
    create: (boardId: string, a: { name?: string; trigger: AutomationTrigger; actions: AutomationAction[] }) => post<AutomationWithRule>(`/boards/${boardId}/automations`, a),
    update: (id: string, a: Partial<{ name: string; enabled: boolean; trigger: AutomationTrigger; actions: AutomationAction[] }>) => patch<AutomationWithRule>(`/automations/${id}`, a),
    remove: (id: string) => del(`/automations/${id}`),
  },
  dashboard: (q: { boardId?: string; weeks?: number; staleDays?: number } = {}) =>
    get<Dashboard>(`/dashboard?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`),
  attachments: {
    listCard: (cardId: string) => get<Attachment[]>(`/cards/${cardId}/attachments`),
    listDocument: (docId: string) => get<Attachment[]>(`/documents/${docId}/attachments`),
    uploadCard: (cardId: string, file: File) => upload(`/cards/${cardId}/attachments`, file),
    uploadDocument: (docId: string, file: File) => upload(`/documents/${docId}/attachments`, file),
    remove: (id: string) => del(`/attachments/${id}`),
  },
  boards: {
    list: () => get<Board[]>('/boards'),
    get: (id: string) => get<BoardDetail>(`/boards/${id}`),
    create: (b: { name: string; description?: string; color?: string; columns?: string[] }) => post<Board>('/boards', b),
    update: (id: string, b: Partial<Pick<Board, 'name' | 'description' | 'color' | 'archived' | 'background'>>) =>
      patch<Board>(`/boards/${id}`, b),
    remove: (id: string) => del(`/boards/${id}`),
    activity: (id: string) => get<Activity[]>(`/boards/${id}/activity?limit=50`),
  },
  columns: {
    create: (boardId: string, c: { name: string; color?: string }) => post<Column>(`/boards/${boardId}/columns`, c),
    update: (id: string, c: Partial<Pick<Column, 'name' | 'color' | 'wipLimit' | 'isDone'>>) =>
      patch<Column>(`/columns/${id}`, c),
    move: (id: string, index: number) => post<Column>(`/columns/${id}/move`, { index }),
    remove: (id: string) => del(`/columns/${id}`),
  },
  cards: {
    search: (params: Record<string, string | number | boolean | undefined>) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
      return get<CardSearchResult[]>(`/cards?${qs}`);
    },
    get: (id: string) => get<Card>(`/cards/${id}`),
    today: () => get<MyDay>('/today'),
    complete: (id: string) => post<Card>(`/cards/${id}/complete`),
    duplicate: (id: string, b: { columnId?: string; title?: string; keepChecklist?: boolean }) => post<Card>(`/cards/${id}/duplicate`, b),
    saveTemplate: (id: string, name: string) => post<CardTemplate>(`/cards/${id}/template`, { name }),
    templates: () => get<CardTemplate[]>('/card-templates'),
    removeTemplate: (id: string) => del(`/card-templates/${id}`),
    fromTemplate: (columnId: string, templateId: string) => post<Card>(`/columns/${columnId}/cards/from-template`, { templateId }),
    comments: (id: string) => get<CardComment[]>(`/cards/${id}/comments`),
    addComment: (id: string, content: string) => post<CardComment>(`/cards/${id}/comments`, { content }),
    editComment: (commentId: string, content: string) => patch<CardComment>(`/comments/${commentId}`, { content }),
    removeComment: (commentId: string) => del(`/comments/${commentId}`),
    activity: (id: string) => get<Activity[]>(`/cards/${id}/activity`),
    create: (columnId: string, c: { title: string } & CardPatch) => post<Card>(`/columns/${columnId}/cards`, c),
    update: (id: string, c: CardPatch) => patch<Card>(`/cards/${id}`, c),
    move: (id: string, columnId: string, index: number) => post<Card>(`/cards/${id}/move`, { columnId, index }),
    remove: (id: string) => del(`/cards/${id}`),
  },
  labels: {
    create: (boardId: string, l: { name: string; color?: string }) => post<Label>(`/boards/${boardId}/labels`, l),
    update: (id: string, l: { name?: string; color?: string }) => patch<Label>(`/labels/${id}`, l),
    remove: (id: string) => del(`/labels/${id}`),
  },
  drawings: {
    list: () => get<DrawingSummary[]>('/drawings'),
    get: (id: string) => get<Drawing>(`/drawings/${id}`),
    create: (name: string) => post<Drawing>('/drawings', { name }),
    update: (id: string, d: Partial<Pick<Drawing, 'name' | 'scene'>>) => put<Drawing>(`/drawings/${id}`, d),
    remove: (id: string) => del(`/drawings/${id}`),
  },
  planTrees: {
    list: () => get<PlanTreeSummary[]>('/plan-trees'),
    get: (id: string) => get<PlanTree>(`/plan-trees/${id}`),
    create: (name: string) => post<PlanTree>('/plan-trees', { name }),
    update: (id: string, t: Partial<Pick<PlanTree, 'name' | 'description' | 'nodes' | 'edges'>>) =>
      put<PlanTree>(`/plan-trees/${id}`, t),
    remove: (id: string) => del(`/plan-trees/${id}`),
  },
  search: (q: string) => get<SearchHit[]>(`/search?q=${encodeURIComponent(q)}`),
  documents: {
    list: (params: { q?: string; tag?: string } = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
      return get<DocumentSummary[]>(`/documents?${qs}`);
    },
    tags: () => get<{ tag: string; count: number }[]>('/documents/tags'),
    get: (id: string) => get<Document>(`/documents/${id}`),
    create: (d: Partial<Pick<Document, 'title' | 'emoji' | 'content' | 'tags' | 'boardId'>> & { title: string }) => post<Document>('/documents', d),
    update: (id: string, d: Partial<Pick<Document, 'title' | 'emoji' | 'content' | 'tags' | 'pinned' | 'boardId'>>) =>
      patch<Document>(`/documents/${id}`, d),
    remove: (id: string) => del(`/documents/${id}`),
  },
  agents: {
    list: () => get<Agent[]>('/agents'),
    tools: () => get<ToolInfo[]>('/agents/tools'),
    create: (a: AgentInput) => post<Agent>('/agents', a),
    update: (id: string, a: Partial<AgentInput>) => patch<Agent>(`/agents/${id}`, a),
    remove: (id: string) => del(`/agents/${id}`),
  },
  routines: {
    list: () => get<(AgentRoutine & { scheduleText: string })[]>('/routines'),
    templates: () => get<RoutineTemplate[]>('/routines/templates'),
    create: (r: RoutineInput) => post<AgentRoutine>('/routines', r),
    update: (id: string, r: Partial<RoutineInput>) => patch<AgentRoutine>(`/routines/${id}`, r),
    remove: (id: string) => del(`/routines/${id}`),
    run: (id: string) => post<{ ok?: boolean; skipped?: boolean; conversationId?: string; documentId?: string }>(`/routines/${id}/run`),
  },
  settings: {
    llm: () => get<LlmSettingsView>('/settings/llm'),
    saveLlm: (s: LlmSettingsInput) => put<{ ok: true }>('/settings/llm', s),
    testLlm: (t: { provider: LlmProviderId; apiKey?: string; baseUrl?: string; model?: string }) =>
      post<{ ok: boolean; message: string; models?: string[] }>('/settings/llm/test', t),
    mcp: () => get<McpInfo>('/settings/mcp'),
  },
  chat: {
    status: (agentId?: string) =>
      get<{ configured: boolean; provider: string | null; model: string | null; agent?: string; reason?: string }>(
        `/chat/status${agentId ? `?agentId=${agentId}` : ''}`,
      ),
    list: () => get<ChatConversation[]>('/chat/conversations'),
    get: (id: string) => get<ChatConversation & { messages: ChatMessage[] }>(`/chat/conversations/${id}`),
    create: (agentId?: string | null) => post<ChatConversation>('/chat/conversations', agentId ? { agentId } : {}),
    update: (id: string, c: { title?: string; agentId?: string | null }) => patch<ChatConversation>(`/chat/conversations/${id}`, c),
    remove: (id: string) => del(`/chat/conversations/${id}`),
    actions: (id: string) => get<PendingAction[]>(`/chat/conversations/${id}/actions`),
    resolveAction: (actionId: string, decision: 'confirm' | 'reject') => post<PendingAction>(`/chat/actions/${actionId}/${decision}`),
    /** Streaming (SSE): chama onEvent com text/tool_start/tool_end e resolve com as mensagens salvas. */
    stream: async (id: string, content: string, onEvent: (e: StreamEvent) => void) => {
      const res = await fetch(`/api/chat/conversations/${id}/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new ApiError(res.status, data?.message ?? res.statusText, data);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let done: { userMessage: ChatMessage; assistantMessage: ChatMessage } | null = null;
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += decoder.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) continue;
            const ev = JSON.parse(line.slice(5)) as StreamEvent | { type: 'done'; userMessage: ChatMessage; assistantMessage: ChatMessage } | { type: 'error'; message: string };
            if (ev.type === 'done') done = ev;
            else if (ev.type === 'error') throw new ApiError(500, ev.message);
            else onEvent(ev);
          }
        }
      }
      if (!done) throw new ApiError(500, 'A conexão foi encerrada antes do fim da resposta');
      return done;
    },
    send: (id: string, content: string) =>
      post<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(`/chat/conversations/${id}/messages`, {
        content,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
  },
};
