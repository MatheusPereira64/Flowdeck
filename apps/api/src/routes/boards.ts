import {
  createBoard,
  createColumn,
  createLabel,
  deleteBoard,
  deleteColumn,
  deleteLabel,
  getBoardDetail,
  listActivity,
  listBoards,
  moveColumn,
  queryBool,
  updateBoard,
  updateColumn,
  updateLabel,
  uuidParam,
} from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

const tag = (t: string) => ({ schema: { tags: [t] } });

export const boardRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  app.get('/boards', tag('boards'), async (req) => {
    const { includeArchived } = z.object({ includeArchived: queryBool.optional() }).parse(req.query);
    return listBoards(db, { includeArchived });
  });
  app.post('/boards', tag('boards'), async (req, reply) => {
    reply.status(201);
    return createBoard(db, req.body as never, req.actor);
  });
  app.get('/boards/:id', tag('boards'), async (req) => getBoardDetail(db, uuidParam.parse(req.params).id));
  app.patch('/boards/:id', tag('boards'), async (req) => updateBoard(db, uuidParam.parse(req.params).id, req.body as never, req.actor));
  app.delete('/boards/:id', tag('boards'), async (req, reply) => {
    await deleteBoard(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
  app.get('/boards/:id/activity', tag('boards'), async (req) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(500).optional() }).parse(req.query);
    return listActivity(db, { boardId: uuidParam.parse(req.params).id, limit });
  });

  // Colunas
  app.post('/boards/:id/columns', tag('columns'), async (req, reply) => {
    reply.status(201);
    return createColumn(db, uuidParam.parse(req.params).id, req.body as never, req.actor);
  });
  app.patch('/columns/:id', tag('columns'), async (req) => updateColumn(db, uuidParam.parse(req.params).id, req.body as never, req.actor));
  app.post('/columns/:id/move', tag('columns'), async (req) => moveColumn(db, uuidParam.parse(req.params).id, req.body as never, req.actor));
  app.delete('/columns/:id', tag('columns'), async (req, reply) => {
    await deleteColumn(db, uuidParam.parse(req.params).id, req.actor);
    return reply.status(204).send();
  });

  // Etiquetas
  app.post('/boards/:id/labels', tag('labels'), async (req, reply) => {
    reply.status(201);
    return createLabel(db, uuidParam.parse(req.params).id, req.body as never);
  });
  app.patch('/labels/:id', tag('labels'), async (req) => updateLabel(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/labels/:id', tag('labels'), async (req, reply) => {
    await deleteLabel(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
