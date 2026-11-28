import { closeDb, loadEnv } from '@kanban/core';
import { startRoutineScheduler } from './agent/routines.js';
import { buildApp } from './app.js';

loadEnv();
const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? 3333);

const app = await buildApp();
let stopScheduler: (() => void) | null = null;

const shutdown = async (signal: string) => {
  app.log.info(`${signal} recebido, encerrando...`);
  stopScheduler?.();
  await app.close();
  await closeDb();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host, port });
stopScheduler = startRoutineScheduler(app.db, app.log);
app.log.info(`Docs em http://${host}:${port}/docs`);
