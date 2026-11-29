import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { DomainError, NotFoundError, getDb, type Db } from '@kanban/core';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { boardRoutes } from './routes/boards.js';
import { cardRoutes } from './routes/cards.js';
import { agentRoutes } from './routes/agents.js';
import { chatRoutes } from './routes/chat.js';
import { documentRoutes } from './routes/documents.js';
import { routineRoutes } from './routes/routines.js';
import { settingsRoutes } from './routes/settings.js';
import { drawingRoutes } from './routes/drawings.js';
import { planTreeRoutes } from './routes/planTrees.js';
import { attachmentRoutes } from './routes/attachments.js';
import { automationRoutes } from './routes/automations.js';
import { backupRoutes } from './routes/backup.js';

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
  }
  interface FastifyRequest {
    actor: string;
  }
}

export async function buildApp(opts: { db?: Db; webOrigin?: string; logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? { level: 'info', transport: undefined },
    bodyLimit: 25 * 1024 * 1024, // cenas do Excalidraw com imagens podem ser grandes
  });

  app.decorate('db', opts.db ?? getDb());
  app.decorateRequest('actor', 'user');
  // Agentes que usam a REST podem se identificar: header `X-Actor: agent:meu-agente`
  app.addHook('onRequest', async (req) => {
    const header = req.headers['x-actor'];
    const actor = Array.isArray(header) ? header[0] : header;
    req.actor = actor && /^[\w:.-]{1,64}$/.test(actor) ? actor : 'user';
  });

  await app.register(cors, {
    origin: opts.webOrigin ?? process.env.WEB_ORIGIN ?? 'http://localhost:5173',
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  });

  await app.register(swagger, {
    openapi: {
      info: { title: 'Kanban Local API', version: '0.1.0', description: 'API dos quadros, desenhos e árvores de planos' },
      tags: [{ name: 'boards' }, { name: 'columns' }, { name: 'cards' }, { name: 'labels' }, { name: 'drawings' }, { name: 'plan-trees' }, { name: 'chat' }, { name: 'agents' }, { name: 'settings' }, { name: 'documents' }, { name: 'routines' }, { name: 'attachments' }, { name: 'dashboard' }, { name: 'automations' }, { name: 'backup' }, { name: 'search' }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: 'ValidationError', issues: err.issues });
    }
    if (err instanceof NotFoundError || err instanceof DomainError) {
      return reply.status(err.statusCode).send({ error: err.name, message: err.message });
    }
    const e = err as { statusCode?: number; name?: string; message?: string };
    if (e.statusCode && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: e.name ?? 'Error', message: e.message ?? '' });
    }
    req.log.error(err);
    return reply.status(500).send({ error: 'InternalServerError', message: 'Erro inesperado' });
  });

  app.get('/api/health', { schema: { hide: true } }, async () => ({ ok: true }));

  await app.register(boardRoutes, { prefix: '/api' });
  await app.register(cardRoutes, { prefix: '/api' });
  await app.register(drawingRoutes, { prefix: '/api' });
  await app.register(planTreeRoutes, { prefix: '/api' });
  await app.register(chatRoutes, { prefix: '/api' });
  await app.register(agentRoutes, { prefix: '/api' });
  await app.register(settingsRoutes, { prefix: '/api' });
  await app.register(documentRoutes, { prefix: '/api' });
  await app.register(routineRoutes, { prefix: '/api' });
  await app.register(multipart);
  await app.register(attachmentRoutes, { prefix: '/api' });
  await app.register(automationRoutes, { prefix: '/api' });
  await app.register(backupRoutes, { prefix: '/api' });

  return app;
}
