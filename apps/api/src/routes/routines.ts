import { createRoutine, deleteRoutine, describeSchedule, listRoutines, ROUTINE_TEMPLATES, updateRoutine, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { runRoutine } from '../agent/routines.js';

const opts = { schema: { tags: ['routines'] } };

export const routineRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.get('/routines', opts, async () => (await listRoutines(db)).map((r) => ({ ...r, scheduleText: describeSchedule(r.schedule) })));
  app.get('/routines/templates', opts, async () => ROUTINE_TEMPLATES.map((t) => ({ ...t, scheduleText: describeSchedule(t.schedule) })));
  app.post('/routines', opts, async (req, reply) => {
    reply.status(201);
    return createRoutine(db, req.body as never);
  });
  app.patch('/routines/:id', opts, async (req) => updateRoutine(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/routines/:id', opts, async (req, reply) => {
    await deleteRoutine(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
  /** Executa agora (aguarda o término; o agente pode levar alguns segundos). */
  app.post('/routines/:id/run', opts, async (req) => runRoutine(db, uuidParam.parse(req.params).id, req.log));
};
