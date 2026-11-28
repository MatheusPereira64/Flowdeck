import { createDocument, deleteDocument, getDocument, listDocuments, listDocumentTags, updateDocument, uuidParam } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';

const opts = { schema: { tags: ['documents'] } };

export const documentRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  /** ?q=&tag=&boardId= */
  app.get('/documents', opts, async (req) => listDocuments(db, req.query as never));
  app.get('/documents/tags', opts, async () => listDocumentTags(db));
  app.post('/documents', opts, async (req, reply) => {
    reply.status(201);
    return createDocument(db, req.body as never);
  });
  app.get('/documents/:id', opts, async (req) => getDocument(db, uuidParam.parse(req.params).id));
  app.patch('/documents/:id', opts, async (req) => updateDocument(db, uuidParam.parse(req.params).id, req.body as never));
  app.delete('/documents/:id', opts, async (req, reply) => {
    await deleteDocument(db, uuidParam.parse(req.params).id);
    return reply.status(204).send();
  });
};
