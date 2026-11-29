import { addComment, addDependency, convertChecklistItem, getCardRelations, removeDependency, completeCard, getDashboard, getMyDay, searchEverything, createCard, createCardFromTemplate, createTemplateFromCard, deleteCardTemplate, duplicateCard, listCardTemplates, deleteCard, deleteComment, getCard, listActivity, listComments, moveCard, searchCards, updateCard, updateComment, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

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
  app.post('/cards/:id/duplicate', opts, async (req, reply) => {
    const body = z.object({ columnId: z.uuid().optional(), title: z.string().max(300).optional(), keepChecklist: z.boolean().optional() }).parse(req.body ?? {});
    reply.status(201);
    return duplicateCard(db, uuidParam.parse(req.params).id, body, req.actor);
  });
  /** Busca global (Ctrl+K): ?q=termo */
  app.get('/search', { schema: { tags: ['search'] } }, async (req) => {
    const { q } = z.object({ q: z.string().max(200).default('') }).parse(req.query);
    return searchEverything(db, q);
  });
  app.get('/today', opts, async () => getMyDay(db));
  app.get('/cards/:id/relations', opts, async (req) => getCardRelations(db, uuidParam.parse(req.params).id));
  app.post('/cards/:id/dependencies', opts, async (req) => {
    const { blockedById } = z.object({ blockedById: z.uuid() }).parse(req.body);
    return addDependency(db, uuidParam.parse(req.params).id, blockedById, req.actor);
  });
  app.delete('/cards/:id/dependencies/:blockedById', opts, async (req) => {
    const p = z.object({ id: z.uuid(), blockedById: z.uuid() }).parse(req.params);
    return removeDependency(db, p.id, p.blockedById, req.actor);
  });
  app.post('/cards/:id/checklist/:itemId/convert', opts, async (req, reply) => {
    const p = z.object({ id: z.uuid(), itemId: z.string().min(1) }).parse(req.params);
    const body = z.object({ columnId: z.uuid().optional() }).parse(req.body ?? {});
    return reply.status(201).send(await convertChecklistItem(db, p.id, p.itemId, body, req.actor));
  });
  app.get('/dashboard', { schema: { tags: ['dashboard'] } }, async (req) => {
    const q = z
      .object({ boardId: z.uuid().optional(), weeks: z.coerce.number().int().min(2).max(26).optional(), staleDays: z.coerce.number().int().min(1).max(90).optional() })
      .parse(req.query);
    return getDashboard(db, q);
  });
  app.post('/cards/:id/complete', opts, async (req) => completeCard(db, uuidParam.parse(req.params).id, req.actor));
  app.get('/card-templates', opts, async () => listCardTemplates(db));
  app.post('/cards/:id/template', opts, async (req, reply) => {
    reply.status(201);
    return createTemplateFromCard(db, uuidParam.parse(req.params).id, (req.body ?? {}) as never);
  });
  app.delete('/card-templates/:id', opts, async (req, reply) => {
    await deleteCardTemplate(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
  app.post('/columns/:id/cards/from-template', opts, async (req, reply) => {
    const { templateId } = z.object({ templateId: z.uuid() }).parse(req.body);
    reply.status(201);
    return createCardFromTemplate(db, templateId, uuidParam.parse(req.params).id, req.actor);
  });
  app.get('/cards/:id/comments', opts, async (req) => listComments(db, uuidParam.parse(req.params).id));
  app.post('/cards/:id/comments', opts, async (req, reply) => {
    reply.status(201);
    return addComment(db, uuidParam.parse(req.params).id, req.body as never, req.actor);
  });
  app.patch('/comments/:id', opts, async (req) => updateComment(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/comments/:id', opts, async (req, reply) => {
    await deleteComment(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
  app.get('/cards/:id/activity', opts, async (req) => listActivity(db, { cardId: uuidParam.parse(req.params).id, limit: 100 }));
  app.delete('/cards/:id', opts, async (req, reply) => {
    await deleteCard(db, uuidParam.parse(req.params).id, req.actor);
    return reply.status(204).send();
  });
};
