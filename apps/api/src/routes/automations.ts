import { createAutomation, deleteAutomation, describeAutomation, listAutomations, updateAutomation, uuidParam } from '@kanban/core';
import type { AutomationAction, AutomationTrigger } from '@kanban/core/types';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['automations'] } };

export const automationRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const withRule = async <T extends { trigger: AutomationTrigger; actions: AutomationAction[] }>(r: T) => ({
    ...r,
    rule: await describeAutomation(db, r.trigger, r.actions),
  });

  app.get('/boards/:id/automations', opts, async (req) => Promise.all((await listAutomations(db, uuidParam.parse(req.params).id)).map(withRule)));
  app.post('/boards/:id/automations', opts, async (req, reply) =>
    reply.status(201).send(await withRule(await createAutomation(db, uuidParam.parse(req.params).id, req.body as never, req.actor))),
  );
  app.patch('/automations/:id', opts, async (req) => withRule(await updateAutomation(db, uuidParam.parse(req.params).id, req.body as never)));
  app.delete('/automations/:id', opts, async (req, reply) => {
    await deleteAutomation(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
