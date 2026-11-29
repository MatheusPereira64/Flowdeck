import { listenChanges, type DbChange } from '@kanban/core';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';

/**
 * Tempo real: o banco avisa (LISTEN/NOTIFY) e repassamos aos navegadores por SSE.
 * As mudanças são agrupadas a cada 250 ms para não inundar o front (ex.: agente movendo 20 cards).
 */
export const eventRoutes: FastifyPluginAsync = async (app) => {
  const clients = new Set<FastifyReply>();
  let pending: DbChange[] = [];
  let timer: NodeJS.Timeout | null = null;

  const flush = () => {
    timer = null;
    if (!pending.length) return;
    // Remove duplicados (mesma tabela + id)
    const seen = new Set<string>();
    const batch = pending.filter((c) => {
      const k = `${c.t}:${c.id}:${c.b}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    pending = [];
    const msg = `event: changes\ndata: ${JSON.stringify(batch)}\n\n`;
    for (const reply of clients) reply.raw.write(msg);
  };

  let stop: (() => Promise<void>) | null = null;
  try {
    stop = await listenChanges((c) => {
      if (!clients.size) return;
      pending.push(c);
      if (pending.length > 500) pending = pending.slice(-500);
      timer ??= setTimeout(flush, 250);
    });
  } catch (err) {
    app.log.warn({ err }, 'tempo real indisponível (LISTEN falhou)');
  }

  const ping = setInterval(() => {
    for (const reply of clients) reply.raw.write(': ping\n\n');
  }, 25_000);

  app.addHook('onClose', async () => {
    clearInterval(ping);
    if (timer) clearTimeout(timer);
    for (const reply of clients) reply.raw.end();
    clients.clear();
    await stop?.().catch(() => {});
  });

  app.get('/events', { schema: { tags: ['events'], hide: true } }, (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(`retry: 3000\nevent: ready\ndata: ${JSON.stringify({ realtime: !!stop })}\n\n`);
    clients.add(reply);
    req.raw.on('close', () => clients.delete(reply));
  });
};
