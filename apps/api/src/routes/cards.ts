import { createCard, deleteCard, getCard, moveCard, searchCards, updateCard, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['cards'] } };

export const cardRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** Busca/agenda: ?q=&boardId=&priority=&dueBefore=&dueAfter=&overdue=true */
  app.get('/cards', opts, async (req) => searchCards(db, req.query as never));
  app.post('/columns/:id/cards', opts, async (req, reply) => {
    reply.status(201);
    return createCard(db, uuidParam.parse(req.params).id, req.body as never, req.actor);
  });
  app.get('/cards/:id', opts, async (req) => getCard(db, uuidParam.parse(req.params).id));
  app.patch('/cards/:id', opts, async (req) => updateCard(db, uuidParam.parse(req.params).id, req.body as never, req.actor));
  app.post('/cards/:id/move', opts, async (req) => moveCard(db, uuidParam.parse(req.params).id, req.body as never, req.actor));
  app.delete('/cards/:id', opts, async (req, reply) => {
    await deleteCard(db, uuidParam.parse(req.params).id, req.actor);
    return reply.status(204).send();
  });
};
