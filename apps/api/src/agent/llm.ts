import { agentToolMap, agentTools, toolJsonSchema, type ToolCallLog, type ToolContext } from '@kanban/core';

/** Configuração do LLM via .env */
export type LlmConfig =
  | { provider: 'anthropic'; apiKey: string; model: string }
  | { provider: 'openai'; baseUrl: string; apiKey?: string; model: string };

export function readLlmConfig(): LlmConfig | { provider: 'none'; reason: string } {
  const provider = (process.env.LLM_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'ollama')).toLowerCase();
  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return { provider: 'none', reason: 'Defina ANTHROPIC_API_KEY no .env' };
    return { provider: 'anthropic', apiKey, model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5' };
  }
  if (provider === 'ollama') {
    return {
      provider: 'openai',
      baseUrl: (process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434').replace(/\/$/, '') + '/v1',
      model: process.env.OLLAMA_MODEL ?? 'qwen2.5:7b',
    };
  }
  if (provider === 'openai') {
    return {
      provider: 'openai',
      baseUrl: (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''),
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    };
  }
  return { provider: 'none', reason: `LLM_PROVIDER desconhecido: ${provider}` };
}

export type HistoryMessage = { role: 'user' | 'assistant'; content: string };
export type AgentResult = { text: string; toolCalls: ToolCallLog[] };

const MAX_STEPS = 12;
const MAX_TOOL_RESULT = 12_000;

function summarize(value: unknown): string {
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return s.length > 280 ? `${s.slice(0, 280)}…` : s;
}

async function execTool(name: string, args: Record<string, unknown>, ctx: ToolContext, log: ToolCallLog[]) {
  const t = agentToolMap.get(name);
  if (!t) {
    log.push({ name, args, ok: false, summary: 'ferramenta inexistente' });
    return { ok: false, content: `Ferramenta desconhecida: ${name}` };
  }
  try {
    const result = await t.run(args, ctx);
    const json = JSON.stringify(result ?? null);
    log.push({ name, args, ok: true, summary: summarize(result) });
    return { ok: true, content: json.length > MAX_TOOL_RESULT ? `${json.slice(0, MAX_TOOL_RESULT)}…(truncado)` : json };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.push({ name, args, ok: false, summary: msg });
    return { ok: false, content: `Erro: ${msg}` };
  }
}

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  } catch (err) {
    throw new Error(`Não foi possível conectar ao LLM (${url}): ${err instanceof Error ? err.message : err}`);
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const e = data?.error as { message?: string } | string | undefined;
    throw new Error(`LLM respondeu ${res.status}: ${typeof e === 'string' ? e : (e?.message ?? res.statusText)}`);
  }
  return data!;
}

// ---------- Anthropic (Messages API) ----------
type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };

async function runAnthropic(cfg: Extract<LlmConfig, { provider: 'anthropic' }>, system: string, history: HistoryMessage[], ctx: ToolContext): Promise<AgentResult> {
  const tools = agentTools.map((t) => ({ name: t.name, description: t.description, input_schema: toolJsonSchema(t) }));
  const messages: { role: 'user' | 'assistant'; content: string | AnthropicBlock[] }[] = history.map((m) => ({ role: m.role, content: m.content }));
  const log: ToolCallLog[] = [];
  const texts: string[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const data = await postJson(
      'https://api.anthropic.com/v1/messages',
      { model: cfg.model, max_tokens: 4096, system, tools, messages },
      { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    );
    const content = (data.content ?? []) as AnthropicBlock[];
    for (const b of content) if (b.type === 'text' && b.text.trim()) texts.push(b.text.trim());
    const uses = content.filter((b): b is Extract<AnthropicBlock, { type: 'tool_use' }> => b.type === 'tool_use');
    if (data.stop_reason !== 'tool_use' || uses.length === 0) break;
    messages.push({ role: 'assistant', content });
    const results: AnthropicBlock[] = [];
    for (const u of uses) {
      const r = await execTool(u.name, u.input ?? {}, ctx, log);
      results.push({ type: 'tool_result', tool_use_id: u.id, content: r.content, is_error: !r.ok });
    }
    messages.push({ role: 'user', content: results });
  }
  return { text: texts.join('\n\n') || 'Pronto.', toolCalls: log };
}

// ---------- OpenAI-compatível (Ollama / OpenAI) ----------
type OaMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

async function runOpenAi(cfg: Extract<LlmConfig, { provider: 'openai' }>, system: string, history: HistoryMessage[], ctx: ToolContext): Promise<AgentResult> {
  const tools = agentTools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: toolJsonSchema(t) } }));
  const messages: OaMessage[] = [{ role: 'system', content: system }, ...history.map((m) => ({ role: m.role, content: m.content }))];
  const log: ToolCallLog[] = [];
  let finalText = '';

  for (let step = 0; step < MAX_STEPS; step++) {
    const data = await postJson(`${cfg.baseUrl}/chat/completions`, { model: cfg.model, messages, tools, temperature: 0.2 }, cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {});
    const msg = (data.choices as { message: OaMessage }[] | undefined)?.[0]?.message;
    if (!msg) throw new Error('Resposta do LLM sem mensagem');
    if (msg.content?.trim()) finalText = msg.content.trim();
    if (!msg.tool_calls?.length) break;
    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      let args: Record<string, unknown> = {};
      try {
        args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
      } catch {
        /* argumentos inválidos: a validação da ferramenta reporta o erro */
      }
      const r = await execTool(call.function.name, args, ctx, log);
      messages.push({ role: 'tool', tool_call_id: call.id, content: r.content });
    }
  }
  return { text: finalText || 'Pronto.', toolCalls: log };
}

export function runAgent(cfg: LlmConfig, system: string, history: HistoryMessage[], ctx: ToolContext) {
  return cfg.provider === 'anthropic' ? runAnthropic(cfg, system, history, ctx) : runOpenAi(cfg, system, history, ctx);
}

export function buildSystemPrompt(timezone: string) {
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
  return `Você é o assistente do Flowdeck, um app local de organização (quadros Kanban, agenda de prazos, desenhos estilo Excalidraw e árvores de planos).
Você conversa em português do Brasil, de forma direta e curta, e EXECUTA as ações usando as ferramentas em vez de só descrever o que faria.

Contexto:
- Agora: ${local} (fuso ${tz}, UTC${offset || '+00:00'}). Ao definir prazos, use datas ISO com esse offset (ex.: 2026-12-05T18:00:00${offset || '+00:00'}); "amanhã", "sexta" etc. são relativos a agora.
- Quadros e colunas podem ser referenciados por nome. Se não souber os nomes, chame list_boards/get_board antes.
- Para estruturar ideias em etapas use create_plan_tree com \`outline\` completo. Para desenhar use draw_flowchart, draw_mindmap ou draw_shapes.
- Nunca exclua nada sem pedido explícito; prefira arquivar.
- Se o pedido for ambíguo e a escolha errada for difícil de desfazer, pergunte antes. Caso contrário, faça e conte em 1-3 frases o que foi feito (com nomes, não ids).`;
}
