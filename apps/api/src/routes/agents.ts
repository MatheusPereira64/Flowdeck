import { createAgent, deleteAgent, listAgents, toolCatalog, updateAgent, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['agents'] } };

export const agentRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.get('/agents', opts, async () => listAgents(db));
  app.get('/agents/tools', opts, async () => toolCatalog());
  app.post('/agents', opts, async (req, reply) => {
    reply.status(201);
    return createAgent(db, req.body as never);
  });
  app.patch('/agents/:id', opts, async (req) => updateAgent(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/agents/:id', opts, async (req, reply) => {
    await deleteAgent(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
