import type { Agent, ChatMessage, PendingAction, ToolCallLog } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowUp, Check, ShieldQuestion, Loader2, Mic, MicOff, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LogoMark } from '../components/Logo';
import { api } from '../lib/api';
import { speak, useSpeechInput } from '../lib/speech';

const TOOL_LABEL: Record<string, string> = {
  list_boards: 'Consultou os quadros',
  global_search: 'Buscou em tudo',
  read_attachment: 'Leu um anexo',
  get_board: 'Leu o quadro',
  create_board: 'Criou um quadro',
  update_board: 'Personalizou o quadro',
  create_column: 'Criou uma coluna',
  create_card: 'Criou um card',
  update_card: 'Atualizou um card',
  get_card: 'Leu um card',
  comment_card: 'Comentou num card',
  duplicate_card: 'Copiou um card',
  toggle_checklist_item: 'Marcou checklist',
  move_card: 'Moveu um card',
  complete_card: 'Concluiu um card',
  delete_card: 'Excluiu um card',
  search_cards: 'Buscou cards',
  upcoming_deadlines: 'Consultou prazos',
  get_my_day: 'Consultou o Meu dia',
  create_label: 'Criou uma etiqueta',
  recent_activity: 'Consultou o histórico',
  list_plan_trees: 'Consultou as árvores',
  get_plan_tree: 'Leu uma árvore',
  create_plan_tree: 'Criou uma árvore de planos',
  add_plan_node: 'Adicionou etapa à árvore',
  update_plan_node: 'Atualizou etapa da árvore',
  list_drawings: 'Consultou os desenhos',
  draw_flowchart: 'Desenhou um fluxograma',
  draw_mindmap: 'Desenhou um mapa mental',
  draw_shapes: 'Desenhou formas',
  list_documents: 'Buscou documentos',
  read_document: 'Leu um documento',
  create_document: 'Criou um documento',
  update_document: 'Atualizou um documento',
};

const SUGGESTIONS = [
  'Planeje meu dia',
  'Crie um quadro "Mudança de casa" com colunas Backlog, Em andamento e Feito',
  'Monte uma árvore de planos para eu aprender agentes de IA',
  'Desenhe um fluxograma do meu processo de deploy',
];

const PREF_KEY = 'flowdeck:chat-prefs';
function loadPrefs(): { autoSend: boolean; readAloud: boolean } {
  try {
    return { autoSend: true, readAloud: false, ...JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') };
  } catch {
    return { autoSend: true, readAloud: false };
  }
}

function toolLink(t: ToolCallLog): string | null {
  const url = /"url":"(\/[^"]+)"/.exec(t.summary)?.[1];
  if (url) return url;
  const boardId = /"boardId":"([0-9a-f-]{36})"/.exec(t.summary)?.[1];
  return boardId ? `/boards/${boardId}` : null;
}
function toolDetail(t: ToolCallLog): string {
  const a = t.args as Record<string, unknown>;
  const v = a.title ?? a.name ?? a.label ?? a.center ?? a.q ?? a.board ?? a.column;
  return typeof v === 'string' ? v : '';
}

export function ChatPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [prefs, setPrefs] = useState(loadPrefs);
  const [pending, setPending] = useState<string | null>(null);
  // Resposta chegando em tempo real (streaming)
  const [live, setLive] = useState<{ text: string; tools: (ToolCallLog & { id: string; running: boolean })[] }>({ text: '', tools: [] });
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  const conversation = useQuery({ queryKey: ['conversation', id], queryFn: () => api.chat.get(id!), enabled: !!id });
  const agents = useQuery({ queryKey: ['agents'], queryFn: api.agents.list });
  const actions = useQuery({ queryKey: ['conversation-actions', id], queryFn: () => api.chat.actions(id!), enabled: !!id });
  const actionsById = new Map(actions.data?.map((a) => [a.id, a]));
  // Agente escolhido para uma conversa nova (antes de existir no banco)
  const [draftAgentId, setDraftAgentId] = useState<string | null>(null);
  const defaultAgent = agents.data?.find((a) => a.isDefault) ?? agents.data?.[0];
  const agentId = (id ? conversation.data?.agentId : draftAgentId) ?? defaultAgent?.id;
  const agent = agents.data?.find((a) => a.id === agentId) ?? defaultAgent;
  const status = useQuery({ queryKey: ['chat-status', agent?.id], queryFn: () => api.chat.status(agent?.id), staleTime: 30_000, enabled: !!agent });

  const changeAgent = useMutation({
    mutationFn: async (newId: string) => {
      if (id) await api.chat.update(id, { agentId: newId });
      else setDraftAgentId(newId);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversation', id] }),
  });

  const send = useMutation({
    mutationFn: async (text: string) => {
      const convId = id ?? (await api.chat.create(agent?.id)).id;
      setLive({ text: '', tools: [] });
      const res = await api.chat.stream(convId, text, (e) =>
        setLive((l) => {
          if (e.type === 'text') return { ...l, text: l.text + e.delta };
          if (e.type === 'tool_start') return { ...l, tools: [...l.tools, { id: e.id, name: e.name, args: e.args, ok: true, summary: '', running: true }] };
          return { ...l, tools: l.tools.map((t) => (t.id === e.id ? { ...t, ok: e.ok, summary: e.summary, running: false, actionId: e.actionId } : t)) };
        }),
      );
      return { convId, res };
    },
    onMutate: (text) => setPending(text),
    onSuccess: async ({ convId, res }) => {
      if (prefs.readAloud) speak(res.assistantMessage.content);
      if (convId !== id) navigate(`/chat/${convId}`, { replace: true });
      // O agente pode ter mudado qualquer coisa: atualiza tudo (espera a conversa recarregar antes de esconder o "ao vivo")
      await qc.invalidateQueries();
    },
    onSettled: () => {
      setPending(null);
      setLive({ text: '', tools: [] });
    },
  });

  const submit = (text: string) => {
    const t = text.trim();
    if (!t || send.isPending) return;
    setInput('');
    send.mutate(t);
  };

  // ?prompt= (ex.: "Planejar meu dia") envia a mensagem automaticamente uma vez
  const [params, setParams] = useSearchParams();
  const autoPrompt = params.get('prompt');
  useEffect(() => {
    if (!autoPrompt || !agent || send.isPending) return;
    setParams({}, { replace: true });
    submit(autoPrompt);
  }, [autoPrompt, agent]); // eslint-disable-line react-hooks/exhaustive-deps

  const speech = useSpeechInput((text) => {
    if (prefs.autoSend) submit(text);
    else setInput((v) => (v ? `${v} ${text}` : text));
  });

  const remove = useMutation({
    mutationFn: () => api.chat.remove(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      navigate('/chat');
    },
  });

  const messages: ChatMessage[] = id ? (conversation.data?.messages ?? []) : [];
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, pending]);

  const empty = messages.length === 0 && !pending;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 px-4 py-3 md:px-6 dark:border-zinc-800">
        <h1 className="min-w-0 flex-1 basis-40 truncate font-semibold">{conversation.data?.title ?? 'Nova conversa'}</h1>
        {agents.data && agent && (
          <label className="flex items-center gap-1.5 text-sm" title="Agente desta conversa">
            <span className="grid size-7 place-items-center rounded-lg text-base" style={{ background: `${agent.color}33` }}>
              {agent.emoji}
            </span>
            <select
              className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
              value={agent.id}
              onChange={(e) => changeAgent.mutate(e.target.value)}
            >
              {agents.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.emoji} {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {status.data?.configured && (
          <span className="hidden rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500 sm:inline dark:bg-zinc-800">
            {status.data.provider} · {status.data.model}
          </span>
        )}
        {id && (
          <button onClick={() => confirm('Excluir esta conversa?') && remove.mutate()} className="rounded p-1.5 text-zinc-500 hover:bg-red-500/10 hover:text-red-500" title="Excluir conversa">
            <Trash2 className="size-4" />
          </button>
        )}
      </header>

      {status.data && !status.data.configured && (
        <div className="mx-6 mt-4 flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle className="size-4 shrink-0" />
          <div>
            <strong>{status.data.agent}</strong> ainda não pode responder: {status.data.reason}.{' '}
            <Link to="/agents?tab=connections" className="font-medium underline">
              Configurar conexão de IA
            </Link>
          </div>
        </div>
      )}

      <div ref={scrollRef} className="scrollbar-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-4 md:px-6 md:py-6">
          {empty && (
            <div className="flex flex-col items-center gap-4 pt-[10vh] text-center">
              <LogoMark size={48} />
              <div>
                <h2 className="text-xl font-semibold">{agent ? `${agent.emoji} ${agent.name}` : 'O que vamos organizar hoje?'}</h2>
                <p className="mt-1 text-sm text-zinc-500">{agent?.description || 'Fale ou escreva. Eu crio e movo cards, monto árvores de planos e desenho no canvas.'}</p>
              </div>
              <div className="grid w-full gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => submit(s)}
                    className="rounded-xl border border-zinc-200 p-3 text-left text-sm hover:border-accent-500/50 hover:bg-accent-500/5 dark:border-zinc-800"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <Message key={m.id} message={m} agent={agent} actions={actionsById} conversationId={id} />
          ))}
          {pending && (
            <>
              <Message message={{ id: 'p', role: 'user', content: pending, toolCalls: [], conversationId: '', createdAt: '' }} />
              {live.text || live.tools.length ? (
                <Message
                  agent={agent}
                  live
                  message={{ id: 'live', role: 'assistant', content: live.text, toolCalls: live.tools, conversationId: '', createdAt: '' }}
                />
              ) : (
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  <Loader2 className="size-4 animate-spin" /> Pensando...
                </div>
              )}
            </>
          )}
          {send.error && <p className="text-sm text-red-500">{send.error.message}</p>}
        </div>
      </div>

      <div className="border-t border-zinc-200 px-3 py-3 md:px-6 md:py-4 dark:border-zinc-800">
        <div className="mx-auto max-w-3xl">
          {(speech.listening || speech.error) && (
            <div className={`mb-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${speech.error ? 'bg-red-500/10 text-red-500' : 'bg-accent-500/10 text-accent-500'}`}>
              {speech.error ? (
                <>
                  <AlertTriangle className="size-4" /> {speech.error}
                </>
              ) : (
                <>
                  <span className="relative flex size-2.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent-500 opacity-75" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-accent-500" />
                  </span>
                  <span className="flex-1 truncate">{speech.interim || 'Ouvindo... fale o que está pensando'}</span>
                  <button onClick={speech.stop} className="rounded p-0.5 hover:bg-accent-500/20" aria-label="Parar">
                    <X className="size-4" />
                  </button>
                </>
              )}
            </div>
          )}
          <form
            className="flex items-end gap-2 rounded-2xl border border-zinc-300 bg-white p-2 focus-within:border-accent-500 dark:border-zinc-700 dark:bg-zinc-900"
            onSubmit={(e) => {
              e.preventDefault();
              submit(input);
            }}
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit(input);
                }
              }}
              placeholder="Descreva o que você está pensando... (Enter envia, Shift+Enter quebra linha)"
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none [field-sizing:content]"
            />
            {speech.supported && (
              <button
                type="button"
                onClick={speech.listening ? speech.stop : speech.start}
                className={`rounded-full p-2 ${speech.listening ? 'bg-red-500 text-white' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}
                title={speech.listening ? 'Parar de ouvir' : 'Falar'}
              >
                {speech.listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
              </button>
            )}
            <button type="submit" disabled={!input.trim() || send.isPending} className="rounded-full bg-accent-500 p-2 text-white disabled:opacity-40" title="Enviar">
              <ArrowUp className="size-5" />
            </button>
          </form>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
            {speech.supported ? (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" className="accent-accent-500" checked={prefs.autoSend} onChange={(e) => setPrefs((p) => ({ ...p, autoSend: e.target.checked }))} />
                Enviar ao parar de falar
              </label>
            ) : (
              <span>Ditado por voz disponível no Chrome e no Edge.</span>
            )}
            <button className="flex items-center gap-1 hover:text-zinc-800 dark:hover:text-zinc-200" onClick={() => setPrefs((p) => ({ ...p, readAloud: !p.readAloud }))}>
              {prefs.readAloud ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
              {prefs.readAloud ? 'Lendo respostas em voz alta' : 'Ler respostas em voz alta'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Message({
  message,
  agent,
  live,
  actions,
  conversationId,
}: {
  message: ChatMessage & { toolCalls: (ToolCallLog & { running?: boolean })[] };
  agent?: Agent;
  live?: boolean;
  actions?: Map<string, PendingAction>;
  conversationId?: string;
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-accent-500 px-4 py-2 text-sm whitespace-pre-wrap text-white">{message.content}</div>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 shrink-0">
        {agent ? (
          <span className="grid size-7 place-items-center rounded-lg text-base" style={{ background: `${agent.color}33` }} title={agent.name}>
            {agent.emoji}
          </span>
        ) : (
          <LogoMark size={26} />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {message.toolCalls.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {message.toolCalls.map((t, i) => {
              if (t.actionId && !live) return null;
              const link = t.ok ? toolLink(t) : null;
              const detail = toolDetail(t);
              const chip = (
                <span
                  className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                    t.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'border-red-500/30 bg-red-500/10 text-red-500'
                  }`}
                  title={t.ok ? t.summary : `Falhou: ${t.summary}`}
                >
                  {'running' in t && t.running ? <Loader2 className="size-3 animate-spin" /> : t.ok ? <Check className="size-3" /> : <X className="size-3" />}
                  <span className="truncate">
                    {TOOL_LABEL[t.name] ?? t.name}
                    {detail && `: ${detail}`}
                  </span>
                </span>
              );
              return link ? (
                <Link key={i} to={link} className="hover:opacity-80">
                  {chip}
                </Link>
              ) : (
                <span key={i}>{chip}</span>
              );
            })}
          </div>
        )}
        {!live &&
          message.toolCalls
            .filter((t) => t.actionId)
            .map((t) => <ActionCard key={t.actionId} call={t} action={actions?.get(t.actionId!)} conversationId={conversationId} />)}
        <div className="text-sm leading-relaxed whitespace-pre-wrap">
          {message.content}
          {live && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-accent-500 align-text-bottom" />}
        </div>
      </div>
    </div>
  );
}

/** Ação proposta pelo agente que precisa da sua confirmação. */
function ActionCard({ call, action, conversationId }: { call: ToolCallLog; action?: PendingAction; conversationId?: string }) {
  const qc = useQueryClient();
  const resolve = useMutation({
    mutationFn: (decision: 'confirm' | 'reject') => api.chat.resolveAction(call.actionId!, decision),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['conversation-actions', conversationId] });
      qc.invalidateQueries({ queryKey: ['conversation', conversationId] });
      qc.invalidateQueries({ queryKey: ['board'] });
      qc.invalidateQueries({ queryKey: ['today'] });
    },
  });
  // Rótulos no infinitivo ("Excluir card"), vindos do catálogo de ferramentas
  const catalog = useQuery({ queryKey: ['agent-tools'], queryFn: api.agents.tools, staleTime: Infinity });
  const label = catalog.data?.find((t) => t.name === call.name)?.label ?? TOOL_LABEL[call.name] ?? call.name;
  const status = action?.status ?? 'pending';
  const detail = toolDetail(call);
  const args = Object.entries(call.args)
    .filter(([k, v]) => !/id$/i.test(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
    .slice(0, 4);
  const tone =
    status === 'pending'
      ? 'border-amber-500/40 bg-amber-500/10'
      : status === 'confirmed'
        ? 'border-emerald-500/30 bg-emerald-500/5'
        : status === 'failed'
          ? 'border-red-500/30 bg-red-500/5'
          : 'border-zinc-300 bg-zinc-100/50 opacity-70 dark:border-zinc-700 dark:bg-zinc-800/30';
  return (
    <div className={`rounded-xl border p-3 text-sm ${tone}`}>
      <div className="flex items-start gap-2">
        <ShieldQuestion className={`mt-0.5 size-4 shrink-0 ${status === 'pending' ? 'text-amber-500' : 'text-zinc-400'}`} />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {label}
            {detail && `: ${detail}`}
          </div>
          {args.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
              {args.map(([k, v]) => (
                <span key={k}>
                  {k}: <span className="text-zinc-700 dark:text-zinc-300">{String(v)}</span>
                </span>
              ))}
            </div>
          )}
          {status === 'pending' ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-amber-600 dark:text-amber-400">O agente quer fazer isso. Confirma?</span>
              <button
                onClick={() => resolve.mutate('confirm')}
                disabled={resolve.isPending}
                className="rounded-md bg-accent-500 px-3 py-1 text-xs font-medium text-white hover:bg-accent-600 disabled:opacity-50"
              >
                Confirmar
              </button>
              <button
                onClick={() => resolve.mutate('reject')}
                disabled={resolve.isPending}
                className="rounded-md border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="mt-1 text-xs text-zinc-500">
              {status === 'confirmed' ? '✅ Confirmado e executado' : status === 'rejected' ? '❌ Cancelado por você' : `⚠️ Falhou: ${action?.result ?? ''}`}
            </div>
          )}
          {resolve.error && <p className="mt-1 text-xs text-red-500">{resolve.error.message}</p>}
        </div>
      </div>
    </div>
  );
}
