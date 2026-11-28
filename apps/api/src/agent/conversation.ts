import {
  addChatMessage,
  getAgent,
  getConversation,
  getDefaultAgent,
  NotFoundError,
  updateConversation,
  type Db,
  type ToolCallLog,
} from '@kanban/core';
import { effectiveProviders, toLlmConfig } from './config.js';
import { buildSystemPrompt, runAgent, type AgentEvent, type HistoryMessage } from './llm.js';

const HISTORY_LIMIT = 30;

export async function agentFor(db: Db, agentId: string | null | undefined) {
  if (agentId) {
    try {
      return await getAgent(db, agentId);
    } catch (e) {
      if (!(e instanceof NotFoundError)) throw e;
    }
  }
  return getDefaultAgent(db);
}

/**
 * Executa um turno completo: salva a mensagem do usuário, roda o agente da conversa
 * (com ferramentas) e salva a resposta. Usado pelo chat, pelo streaming e pelas rotinas.
 */
export async function runConversationTurn(
  db: Db,
  conversationId: string,
  content: string,
  opts: { timezone?: string; onEvent?: (e: AgentEvent) => void; extraInstructions?: string } = {},
) {
  const conv = await getConversation(db, conversationId);
  const agent = await agentFor(db, conv.agentId);
  const cfg = toLlmConfig(await effectiveProviders(db), agent.provider, agent.model);

  const userMessage = await addChatMessage(db, conversationId, { role: 'user', content });
  if (conv.messages.length === 0 && conv.title === 'Nova conversa') {
    await updateConversation(db, conversationId, { title: content.length > 60 ? `${content.slice(0, 57)}…` : content });
  }

  if (cfg.provider === 'none') {
    const assistantMessage = await addChatMessage(db, conversationId, {
      role: 'assistant',
      content: `⚠️ O agente "${agent.name}" não está configurado: ${cfg.reason}.`,
    });
    return { userMessage, assistantMessage, ok: false as const };
  }

  const history: HistoryMessage[] = conv.messages.slice(-HISTORY_LIMIT).map((m) => ({
    role: m.role,
    content:
      m.toolCalls.length > 0
        ? `${m.content}\n\n[ações executadas: ${m.toolCalls.map((t) => `${t.name}${t.ok ? '' : ' (falhou)'}`).join(', ')}]`
        : m.content,
  }));
  history.push({ role: 'user', content });

  const actor = `agent:${agent.name.toLowerCase().replace(/[^\w.-]+/g, '-').slice(0, 40) || 'chat'}`;
  const instructions = [agent.instructions, opts.extraInstructions].filter(Boolean).join('\n\n');
  try {
    const result = await runAgent(
      cfg,
      buildSystemPrompt(opts.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, { name: agent.name, instructions }),
      history,
      { db, actor },
      agent.tools,
      opts.onEvent,
      { mode: agent.confirmMode, conversationId },
    );
    const assistantMessage = await addChatMessage(db, conversationId, { role: 'assistant', content: result.text, toolCalls: result.toolCalls });
    return { userMessage, assistantMessage, ok: true as const };
  } catch (err) {
    const assistantMessage = await addChatMessage(db, conversationId, {
      role: 'assistant',
      content: `⚠️ ${err instanceof Error ? err.message : 'Falha ao falar com o LLM'}`,
      toolCalls: [] as ToolCallLog[],
    });
    return { userMessage, assistantMessage, ok: false as const, error: err };
  }
}
