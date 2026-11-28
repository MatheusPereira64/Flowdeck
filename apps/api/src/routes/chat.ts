import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  sendMessageSchema,
  updateConversation,
  uuidParam,
} from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { effectiveProviders, testProvider, toLlmConfig } from '../agent/config.js';
import { agentFor, runConversationTurn } from '../agent/conversation.js';

const opts = { schema: { tags: ['chat'] } };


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
  app.post('/chat/conversations/:id/messages', opts, async (req) => {
    const { id } = uuidParam.parse(req.params);
    const { content, timezone } = sendMessageSchema.parse(req.body);
    const { userMessage, assistantMessage, error } = await runConversationTurn(db, id, content, { timezone });
    if (error) req.log.error(error);
    return { userMessage, assistantMessage };
  });
};
