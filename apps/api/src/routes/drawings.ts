import { createDrawing, deleteDrawing, getDrawing, listDrawings, updateDrawing, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['drawings'] } };

export const drawingRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.get('/drawings', opts, async () => listDrawings(db));
  app.post('/drawings', opts, async (req, reply) => {
    reply.status(201);
    return createDrawing(db, req.body as never);
  });
  app.get('/drawings/:id', opts, async (req) => getDrawing(db, uuidParam.parse(req.params).id));
  app.put('/drawings/:id', opts, async (req) => updateDrawing(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/drawings/:id', opts, async (req, reply) => {
    await deleteDrawing(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
