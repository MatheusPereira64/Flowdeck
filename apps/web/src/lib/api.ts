import type {
  Activity,
  Board,
  BoardDetail,
  Card,
  CardSearchResult,
  ChatConversation,
  ChatMessage,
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

export type CardPatch = Partial<
  Pick<Card, 'title' | 'description' | 'priority' | 'color' | 'startDate' | 'dueDate' | 'checklist' | 'labelIds' | 'archived'>
>;

export const api = {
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
  chat: {
    status: () => get<{ configured: boolean; provider: string | null; model: string | null; reason?: string }>('/chat/status'),
    list: () => get<ChatConversation[]>('/chat/conversations'),
    get: (id: string) => get<ChatConversation & { messages: ChatMessage[] }>(`/chat/conversations/${id}`),
    create: () => post<ChatConversation>('/chat/conversations', {}),
    rename: (id: string, title: string) => patch<ChatConversation>(`/chat/conversations/${id}`, { title }),
    remove: (id: string) => del(`/chat/conversations/${id}`),
    send: (id: string, content: string) =>
      post<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(`/chat/conversations/${id}/messages`, {
        content,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
  },
};
