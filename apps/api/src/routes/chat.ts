import {
  addChatMessage,
  createConversation,
  deleteConversation,
  getAgent,
  getConversation,
  getDefaultAgent,
  listConversations,
  NotFoundError,
  sendMessageSchema,
  updateConversation,
  uuidParam,
  type Db,
} from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { effectiveProviders, testProvider, toLlmConfig } from '../agent/config.js';
import { buildSystemPrompt, runAgent, type HistoryMessage } from '../agent/llm.js';

const opts = { schema: { tags: ['chat'] } };
const HISTORY_LIMIT = 30;

async function agentFor(db: Db, agentId: string | null | undefined) {
  if (agentId) {
    try {
      return await getAgent(db, agentId);
    } catch (e) {
      if (!(e instanceof NotFoundError)) throw e;
    }
  }
  return getDefaultAgent(db);
}

export const chatRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** Status do agente (conexão + modelo efetivos). `?agentId=` opcional. */
  app.get('/chat/status', opts, async (req) => {
    const { agentId } = z.object({ agentId: z.uuid().optional() }).parse(req.query);
    const agent = await agentFor(db, agentId);
    const eff = await effectiveProviders(db);
    const cfg = toLlmConfig(eff, agent.provider, agent.model);
    const provider = agent.provider ?? eff.defaultProvider;
    if (cfg.provider === 'none') return { configured: false, provider, model: null, agent: agent.name, reason: cfg.reason };
    if (provider === 'ollama') {
      const t = await testProvider({ ...eff, ollama: { ...eff.ollama, model: cfg.model } }, 'ollama');
      if (!t.ok) return { configured: false, provider, model: cfg.model, agent: agent.name, reason: t.message };
    }
    return { configured: true, provider, model: cfg.model, agent: agent.name };
  });

  app.get('/chat/conversations', opts, async () => listConversations(db));
  app.post('/chat/conversations', opts, async (req, reply) => {
    reply.status(201);
    return createConversation(db, (req.body ?? {}) as never);
  });
  app.get('/chat/conversations/:id', opts, async (req) => getConversation(db, uuidParam.parse(req.params).id));
  app.patch('/chat/conversations/:id', opts, async (req) => updateConversation(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/chat/conversations/:id', opts, async (req, reply) => {
    await deleteConversation(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });

  /** Envia uma mensagem e roda o agente da conversa (com ferramentas) até a resposta final. */
  app.post('/chat/conversations/:id/messages', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const { content, timezone } = sendMessageSchema.parse(req.body);
    const conv = await getConversation(db, id);
    const agent = await agentFor(db, conv.agentId);
    const cfg = toLlmConfig(await effectiveProviders(db), agent.provider, agent.model);

    const userMessage = await addChatMessage(db, id, { role: 'user', content });
    if (conv.messages.length === 0 && conv.title === 'Nova conversa') {
      await updateConversation(db, id, { title: content.length > 60 ? `${content.slice(0, 57)}…` : content });
    }

    if (cfg.provider === 'none') {
      const assistantMessage = await addChatMessage(db, id, {
        role: 'assistant',
        content: `⚠️ O agente "${agent.name}" não está configurado: ${cfg.reason}.`,
      });
      return { userMessage, assistantMessage };
    }

    const history: HistoryMessage[] = conv.messages.slice(-HISTORY_LIMIT).map((m) => ({
      role: m.role,
      content:
        m.toolCalls.length > 0
          ? `${m.content}\n\n[ações executadas: ${m.toolCalls.map((t) => `${t.name}${t.ok ? '' : ' (falhou)'}`).join(', ')}]`
          : m.content,
    }));
    history.push({ role: 'user', content });

    try {
      const actor = `agent:${agent.name.toLowerCase().replace(/[^\w.-]+/g, '-').slice(0, 40) || 'chat'}`;
      const result = await runAgent(cfg, buildSystemPrompt(timezone ?? 'America/Manaus', agent), history, { db, actor }, agent.tools);
      const assistantMessage = await addChatMessage(db, id, { role: 'assistant', content: result.text, toolCalls: result.toolCalls });
      return { userMessage, assistantMessage };
    } catch (err) {
      req.log.error(err);
      const assistantMessage = await addChatMessage(db, id, { role: 'assistant', content: `⚠️ ${err instanceof Error ? err.message : 'Falha ao falar com o LLM'}` });
      return reply.status(200).send({ userMessage, assistantMessage });
    }
  });
};
