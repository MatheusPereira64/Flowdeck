import { createPlanTree, deletePlanTree, getPlanTree, listPlanTrees, updatePlanTree, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['plan-trees'] } };

export const planTreeRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.get('/plan-trees', opts, async () => listPlanTrees(db));
  app.post('/plan-trees', opts, async (req, reply) => {
    reply.status(201);
    return createPlanTree(db, req.body as never);
  });
  app.get('/plan-trees/:id', opts, async (req) => getPlanTree(db, uuidParam.parse(req.params).id));
  app.put('/plan-trees/:id', opts, async (req) => updatePlanTree(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/plan-trees/:id', opts, async (req, reply) => {
    await deletePlanTree(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
