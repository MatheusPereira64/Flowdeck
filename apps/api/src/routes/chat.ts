import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  sendMessageSchema,
  listPendingActions,
  resolvePendingAction,
  addChatMessage,
  TOOL_META,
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

  app.get('/chat/conversations/:id/actions', opts, async (req) => listPendingActions(db, uuidParam.parse(req.params).id));

  /** Confirma ou recusa uma ação proposta por um agente; registra o resultado na conversa. */
  app.post('/chat/actions/:id/:decision', opts, async (req) => {
    const { id, decision } = z.object({ id: z.uuid(), decision: z.enum(['confirm', 'reject']) }).parse(req.params);
    const action = await resolvePendingAction(db, id, decision);
    const label = TOOL_META[action.tool]?.label ?? action.tool;
    const what = typeof action.args.title === 'string' ? ` "${action.args.title}"` : '';
    const text =
      action.status === 'rejected'
        ? `❌ Você cancelou: ${label}${what}.`
        : action.status === 'failed'
          ? `⚠️ Você confirmou "${label}", mas falhou: ${action.result}`
          : `✅ Você confirmou: ${label}${what}. Feito.`;
    await addChatMessage(db, action.conversationId, {
      role: 'assistant',
      content: text,
      toolCalls: action.status === 'confirmed' ? [{ name: action.tool, args: action.args, ok: true, summary: action.result ?? '' }] : [],
    });
    return action;
  });

  /**
   * Versão em streaming (Server-Sent Events): envia `text`, `tool_start`, `tool_end` em tempo real
   * e, no fim, `done` com as mensagens salvas. Se o cliente desconectar, o turno continua e é salvo.
   */
  app.post('/chat/conversations/:id/stream', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const { content, timezone } = sendMessageSchema.parse(req.body);
    await getConversation(db, id); // 404 antes de abrir o stream
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'access-control-allow-origin': (req.headers.origin as string | undefined) ?? '*',
    });
    let open = true;
    raw.on('close', () => (open = false));
    const send = (data: unknown) => open && raw.write(`data: ${JSON.stringify(data)}\n\n`);
    const ping = setInterval(() => open && raw.write(': ping\n\n'), 15_000);
    try {
      const { userMessage, assistantMessage, error } = await runConversationTurn(db, id, content, { timezone, onEvent: send });
      if (error) req.log.error(error);
      send({ type: 'done', userMessage, assistantMessage });
    } catch (err) {
      req.log.error(err);
      send({ type: 'error', message: err instanceof Error ? err.message : 'Erro inesperado' });
    } finally {
      clearInterval(ping);
      if (open) raw.end();
    }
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
