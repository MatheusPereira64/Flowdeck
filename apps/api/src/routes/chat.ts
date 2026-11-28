import {
  addChatMessage,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
  sendMessageSchema,
  uuidParam,
} from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { buildSystemPrompt, readLlmConfig, runAgent, type HistoryMessage } from '../agent/llm.js';

const opts = { schema: { tags: ['chat'] } };
const HISTORY_LIMIT = 30;

export const chatRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  app.get('/chat/status', opts, async () => {
    const cfg = readLlmConfig();
    if (cfg.provider === 'none') return { configured: false, provider: null, model: null, reason: cfg.reason };
    const provider = cfg.provider === 'anthropic' ? 'anthropic' : (process.env.LLM_PROVIDER ?? 'ollama').toLowerCase();
    if (provider === 'ollama' && cfg.provider === 'openai') {
      // Verifica se o Ollama está rodando e se o modelo foi baixado
      try {
        const res = await fetch(cfg.baseUrl.replace(/\/v1$/, '/api/tags'), { signal: AbortSignal.timeout(1500) });
        const tags = (await res.json()) as { models?: { name: string }[] };
        const has = tags.models?.some((m) => m.name === cfg.model || m.name === `${cfg.model}:latest`);
        if (!has) return { configured: false, provider, model: cfg.model, reason: `o modelo ${cfg.model} não está baixado no Ollama (rode: ollama pull ${cfg.model})` };
      } catch {
        return { configured: false, provider, model: cfg.model, reason: 'o Ollama não está rodando em ' + cfg.baseUrl.replace(/\/v1$/, '') + ' — instale em ollama.com ou configure a Anthropic' };
      }
    }
    return { configured: true, provider, model: cfg.model };
  });

  app.get('/chat/conversations', opts, async () => listConversations(db));
  app.post('/chat/conversations', opts, async (req, reply) => {
    reply.status(201);
    return createConversation(db, (req.body ?? {}) as never);
  });
  app.get('/chat/conversations/:id', opts, async (req) => getConversation(db, uuidParam.parse(req.params).id));
  app.patch('/chat/conversations/:id', opts, async (req) => renameConversation(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/chat/conversations/:id', opts, async (req, reply) => {
    await deleteConversation(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });

  /** Envia uma mensagem e roda o agente (com ferramentas) até a resposta final. */
  app.post('/chat/conversations/:id/messages', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const { content, timezone } = sendMessageSchema.parse(req.body);
    const conv = await getConversation(db, id);
    const cfg = readLlmConfig();

    const userMessage = await addChatMessage(db, id, { role: 'user', content });
    if (conv.messages.length === 0 && conv.title === 'Nova conversa') {
      await renameConversation(db, id, { title: content.length > 60 ? `${content.slice(0, 57)}…` : content });
    }

    if (cfg.provider === 'none') {
      const assistantMessage = await addChatMessage(db, id, { role: 'assistant', content: `⚠️ O agente não está configurado: ${cfg.reason}. Veja a seção "Chat com agente" do README.` });
      return { userMessage, assistantMessage };
    }

    // Histórico em texto; ações anteriores entram como contexto resumido
    const history: HistoryMessage[] = conv.messages.slice(-HISTORY_LIMIT).map((m) => ({
      role: m.role,
      content:
        m.toolCalls.length > 0
          ? `${m.content}\n\n[ações executadas: ${m.toolCalls.map((t) => `${t.name}${t.ok ? '' : ' (falhou)'}`).join(', ')}]`
          : m.content,
    }));
    history.push({ role: 'user', content });

    try {
      const result = await runAgent(cfg, buildSystemPrompt(timezone ?? 'America/Manaus'), history, { db, actor: 'agent:chat' });
      const assistantMessage = await addChatMessage(db, id, { role: 'assistant', content: result.text, toolCalls: result.toolCalls });
      return { userMessage, assistantMessage };
    } catch (err) {
      req.log.error(err);
      const assistantMessage = await addChatMessage(db, id, { role: 'assistant', content: `⚠️ ${err instanceof Error ? err.message : 'Falha ao falar com o LLM'}` });
      return reply.status(200).send({ userMessage, assistantMessage });
    }
  });
};
