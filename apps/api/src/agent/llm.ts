import {
  agentToolMap,
  agentTools,
  createPendingAction,
  needsConfirmation,
  splitToolImage,
  toolJsonSchema,
  type AgentTool,
  type ConfirmMode,
  type ToolCallLog,
  type ToolContext,
  type ToolImage,
} from '@kanban/core';

import type { LlmConfig } from './config.js';

export type HistoryMessage = { role: 'user' | 'assistant'; content: string };
/** Eventos emitidos durante a execução (streaming). */
export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'tool_end'; id: string; name: string; ok: boolean; summary: string; actionId?: string };
/** Política de confirmação: ações sensíveis viram pendentes em vez de executar. */
export type ConfirmPolicy = { mode: ConfirmMode; conversationId: string };
export type AgentResult = { text: string; toolCalls: ToolCallLog[] };

const MAX_STEPS = 12;
const MAX_TOOL_RESULT = 12_000;

function summarize(value: unknown): string {
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 280 ? `${s.slice(0, 280)}…` : s;
}

async function execTool(name: string, args: Record<string, unknown>, ctx: ToolContext, log: ToolCallLog[], allowed: Set<string>) {
  const t = agentToolMap.get(name);
  if (!t || !allowed.has(name)) {
    log.push({ name, args, ok: false, summary: 'ferramenta inexistente' });
    return { ok: false, content: `Ferramenta indisponível para este agente: ${name}`, image: null as ToolImage | null };
  }
  try {
    const { data, image } = splitToolImage(await t.run(args, ctx));
    const json = JSON.stringify(data ?? null);
    log.push({ name, args, ok: true, summary: summarize(data) });
    return { ok: true, content: json.length > MAX_TOOL_RESULT ? `${json.slice(0, MAX_TOOL_RESULT)}…(truncado)` : json, image };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.push({ name, args, ok: false, summary: msg });
    return { ok: false, content: `Erro: ${msg}`, image: null };
  }
}

type Emit = (e: AgentEvent) => void;

async function openStream(url: string, body: unknown, headers: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
  } catch (err) {
    throw new Error(`Não foi possível conectar ao LLM (${url}): ${err instanceof Error ? err.message : err}`);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: { message?: string } | string } | null;
    const e = data?.error;
    throw new Error(`LLM respondeu ${res.status}: ${typeof e === 'string' ? e : (e?.message ?? res.statusText)}`);
  }
  return res;
}

/** Lê um corpo SSE e entrega cada `data:` como JSON. */
async function readSse(res: Response, onData: (json: Record<string, unknown>) => void) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, '');
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          onData(JSON.parse(payload) as Record<string, unknown>);
        } catch {
          /* linha incompleta/ruído: ignora */
        }
      }
    }
  }
}

const isJson = (res: Response) => (res.headers.get('content-type') ?? '').includes('application/json');

/** Junta textos de passos diferentes com uma linha em branco, emitindo os deltas. */
function textCollector(emit?: Emit) {
  const parts: string[] = [];
  let current = '';
  return {
    delta(t: string) {
      if (!t) return;
      if (!current && parts.length) emit?.({ type: 'text', delta: '\n\n' });
      current += t;
      emit?.({ type: 'text', delta: t });
    },
    endStep() {
      if (current.trim()) parts.push(current.trim());
      current = '';
    },
    result: () => parts.join('\n\n'),
  };
}

async function runTool(
  id: string,
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
  log: ToolCallLog[],
  allowed: Set<string>,
  emit?: Emit,
  policy?: ConfirmPolicy,
) {
  emit?.({ type: 'tool_start', id, name, args });
  if (policy && allowed.has(name) && needsConfirmation(name, policy.mode)) {
    const action = await createPendingAction(ctx.db, { conversationId: policy.conversationId, tool: name, args, actor: ctx.actor });
    const summary = 'aguardando sua confirmação';
    log.push({ name, args, ok: true, summary, actionId: action.id });
    emit?.({ type: 'tool_end', id, name, ok: true, summary, actionId: action.id });
    return {
      ok: true,
      image: null,
      content:
        'AÇÃO NÃO EXECUTADA AINDA: ela exige confirmação do usuário, que verá os botões Confirmar/Cancelar no app. ' +
        'Explique em uma frase o que será feito quando ele confirmar; não repita a chamada.',
    };
  }
  const r = await execTool(name, args, ctx, log, allowed);
  const last = log.at(-1)!;
  emit?.({ type: 'tool_end', id, name, ok: r.ok, summary: last.summary });
  return r;
}

// ---------- Anthropic (Messages API, streaming) ----------
type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | {
      type: 'tool_result';
      tool_use_id: string;
      content: string | ({ type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } })[];
      is_error?: boolean;
    };

/** Formatos de imagem aceitos pela API da Anthropic. */
const ANTHROPIC_IMAGE = /^image\/(png|jpeg|gif|webp)$/;

async function runAnthropic(
  cfg: Extract<LlmConfig, { provider: 'anthropic' }>,
  system: string,
  history: HistoryMessage[],
  ctx: ToolContext,
  toolset: AgentTool[],
  emit?: Emit,
  policy?: ConfirmPolicy,
): Promise<AgentResult> {
  const allowed = new Set(toolset.map((t) => t.name));
  const tools = toolset.map((t) => ({ name: t.name, description: t.description, input_schema: toolJsonSchema(t) }));
  const messages: { role: 'user' | 'assistant'; content: string | AnthropicBlock[] }[] = history.map((m) => ({ role: m.role, content: m.content }));
  const log: ToolCallLog[] = [];
  const text = textCollector(emit);
  const base = (process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, '');

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await openStream(
      `${base}/v1/messages`,
      { model: cfg.model, max_tokens: 4096, system, stream: true, ...(tools.length ? { tools } : {}), messages },
      { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    );
    const blocks: ({ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; json: string })[] = [];
    let stopReason: string | undefined;
    if (isJson(res)) {
      const data = (await res.json()) as { content?: AnthropicBlock[]; stop_reason?: string };
      stopReason = data.stop_reason;
      for (const b of data.content ?? []) {
        if (b.type === 'text') {
          text.delta(b.text);
          blocks.push({ type: 'text', text: b.text });
        } else if (b.type === 'tool_use') blocks.push({ type: 'tool_use', id: b.id, name: b.name, json: JSON.stringify(b.input ?? {}) });
      }
    } else {
      await readSse(res, (ev) => {
        const t = ev.type as string;
        if (t === 'content_block_start') {
          const cb = ev.content_block as { type: string; id?: string; name?: string; text?: string };
          blocks[ev.index as number] = cb.type === 'tool_use' ? { type: 'tool_use', id: cb.id!, name: cb.name!, json: '' } : { type: 'text', text: cb.text ?? '' };
          if (cb.type === 'text' && cb.text) text.delta(cb.text);
        } else if (t === 'content_block_delta') {
          const d = ev.delta as { type: string; text?: string; partial_json?: string };
          const b = blocks[ev.index as number];
          if (d.type === 'text_delta' && b?.type === 'text') {
            b.text += d.text ?? '';
            text.delta(d.text ?? '');
          } else if (d.type === 'input_json_delta' && b?.type === 'tool_use') b.json += d.partial_json ?? '';
        } else if (t === 'message_delta') {
          stopReason = (ev.delta as { stop_reason?: string }).stop_reason ?? stopReason;
        } else if (t === 'error') {
          throw new Error(`LLM: ${(ev.error as { message?: string })?.message ?? 'erro no streaming'}`);
        }
      });
    }
    text.endStep();
    const content: AnthropicBlock[] = blocks.filter(Boolean).map((b) => {
      if (b.type === 'text') return { type: 'text', text: b.text };
      let input: Record<string, unknown> = {};
      try {
        input = b.json ? (JSON.parse(b.json) as Record<string, unknown>) : {};
      } catch {
        /* JSON incompleto: a validação da ferramenta reporta o erro */
      }
      return { type: 'tool_use', id: b.id, name: b.name, input };
    });
    const uses = content.filter((b): b is Extract<AnthropicBlock, { type: 'tool_use' }> => b.type === 'tool_use');
    if (stopReason !== 'tool_use' || uses.length === 0) break;
    messages.push({ role: 'assistant', content });
    const results: AnthropicBlock[] = [];
    for (const u of uses) {
      const r = await runTool(u.id, u.name, u.input, ctx, log, allowed, emit, policy);
      const img = r.image && ANTHROPIC_IMAGE.test(r.image.mime) ? r.image : null;
      results.push({
        type: 'tool_result',
        tool_use_id: u.id,
        content: img
          ? [
              { type: 'text', text: r.content },
              { type: 'image', source: { type: 'base64', media_type: img.mime, data: img.base64 } },
            ]
          : r.content,
        is_error: !r.ok,
      });
    }
    messages.push({ role: 'user', content: results });
  }
  return { text: text.result() || 'Pronto.', toolCalls: log };
}

// ---------- OpenAI-compatível (Ollama / OpenAI, streaming) ----------
type OaToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
type OaPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type OaMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | OaPart[] | null; tool_calls?: OaToolCall[]; tool_call_id?: string };

async function runOpenAi(
  cfg: Extract<LlmConfig, { provider: 'openai-compatible' }>,
  system: string,
  history: HistoryMessage[],
  ctx: ToolContext,
  toolset: AgentTool[],
  emit?: Emit,
  policy?: ConfirmPolicy,
): Promise<AgentResult> {
  const allowed = new Set(toolset.map((t) => t.name));
  const tools = toolset.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: toolJsonSchema(t) } }));
  const messages: OaMessage[] = [{ role: 'system', content: system }, ...history.map((m) => ({ role: m.role, content: m.content }))];
  const log: ToolCallLog[] = [];
  const text = textCollector(emit);

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await openStream(
      `${cfg.baseUrl}/chat/completions`,
      { model: cfg.model, messages, stream: true, ...(tools.length ? { tools } : {}), temperature: 0.2 },
      cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {},
    );
    let content = '';
    const calls: OaToolCall[] = [];
    if (isJson(res)) {
      const data = (await res.json()) as { choices?: { message: OaMessage }[] };
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new Error('Resposta do LLM sem mensagem');
      content = typeof msg.content === 'string' ? msg.content : '';
      text.delta(content);
      calls.push(...(msg.tool_calls ?? []));
    } else {
      await readSse(res, (ev) => {
        const delta = (ev.choices as { delta?: { content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[] | undefined)?.[0]
          ?.delta;
        if (!delta) return;
        if (delta.content) {
          content += delta.content;
          text.delta(delta.content);
        }
        for (const tc of delta.tool_calls ?? []) {
          const c = (calls[tc.index] ??= { id: tc.id ?? `call_${tc.index}`, type: 'function', function: { name: '', arguments: '' } });
          if (tc.id) c.id = tc.id;
          if (tc.function?.name) c.function.name += tc.function.name;
          if (tc.function?.arguments) c.function.arguments += tc.function.arguments;
        }
      });
    }
    text.endStep();
    const toolCalls = calls.filter(Boolean);
    if (!toolCalls.length) break;
    messages.push({ role: 'assistant', content, tool_calls: toolCalls });
    // Mensagens 'tool' só aceitam texto: imagens vão numa mensagem de usuário logo depois
    const images: OaPart[] = [];
    for (const call of toolCalls) {
      let args: Record<string, unknown> = {};
      try {
        args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
      } catch {
        /* argumentos inválidos: a validação da ferramenta reporta o erro */
      }
      const r = await runTool(call.id, call.function.name, args, ctx, log, allowed, emit, policy);
      messages.push({ role: 'tool', tool_call_id: call.id, content: r.content });
      if (r.image) {
        images.push({ type: 'text', text: `Imagem retornada por ${call.function.name}:` });
        images.push({ type: 'image_url', image_url: { url: `data:${r.image.mime};base64,${r.image.base64}` } });
      }
    }
    if (images.length) messages.push({ role: 'user', content: images });
  }
  return { text: text.result() || 'Pronto.', toolCalls: log };
}

/** `allowedTools` vazio = todas as ferramentas. `onEvent` recebe texto e ferramentas em tempo real. */
export function runAgent(
  cfg: LlmConfig,
  system: string,
  history: HistoryMessage[],
  ctx: ToolContext,
  allowedTools: string[] = [],
  onEvent?: Emit,
  policy?: ConfirmPolicy,
) {
  const toolset = allowedTools.length ? agentTools.filter((t) => allowedTools.includes(t.name)) : agentTools;
  return cfg.provider === 'anthropic'
    ? runAnthropic(cfg, system, history, ctx, toolset, onEvent, policy)
    : runOpenAi(cfg, system, history, ctx, toolset, onEvent, policy);
}

export function buildSystemPrompt(timezone: string, agent?: { name: string; instructions: string }) {
  const now = new Date();
  let tz = timezone;
  let local: string;
  let offset = '';
  try {
    local = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, dateStyle: 'full', timeStyle: 'short' }).format(now);
    offset = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value.replace('GMT', '') ?? '';
  } catch {
    tz = 'UTC';
    local = now.toISOString();
  }
  const persona = agent && agent.name !== 'Assistente Flowdeck' ? `Seu nome é "${agent.name}". ` : '';
  const custom = agent?.instructions.trim() ? `\n\nInstruções do usuário para você (siga-as):\n${agent.instructions.trim()}` : '';
  return `${persona}Você é um assistente do Flowdeck, um app local de organização (quadros Kanban, agenda de prazos, desenhos estilo Excalidraw e árvores de planos).
Você conversa em português do Brasil, de forma direta e curta, e EXECUTA as ações usando as ferramentas em vez de só descrever o que faria.

Contexto:
- Agora: ${local} (fuso ${tz}, UTC${offset || '+00:00'}). Ao definir prazos, use datas ISO com esse offset (ex.: 2026-12-05T18:00:00${offset || '+00:00'}); "amanhã", "sexta" etc. são relativos a agora.
- Quadros e colunas podem ser referenciados por nome. Se não souber os nomes, chame list_boards/get_board antes.
- Para estruturar ideias em etapas use create_plan_tree com \`outline\` completo. Para desenhar use draw_flowchart, draw_mindmap ou draw_shapes.
- Nunca exclua nada sem pedido explícito; prefira arquivar. Algumas ações podem exigir confirmação do usuário no app: nesse caso, avise o que será feito ao confirmar.
- Se o pedido for ambíguo e a escolha errada for difícil de desfazer, pergunte antes. Caso contrário, faça e conte em 1-3 frases o que foi feito (com nomes, não ids).${custom}`;
}
