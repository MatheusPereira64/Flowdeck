import { closeDb, getDb, loadEnv, runMigrations, startBackupScheduler, sweepOrphanAttachments } from '@kanban/core';
import { startRoutineScheduler } from './agent/routines.js';
import { buildApp } from './app.js';

loadEnv();
const args = new Set(process.argv.slice(2));
// --lan: aceita conexões da rede de casa (celular, notebook); --serve-web: entrega o front buildado
const host = args.has('--lan') ? '0.0.0.0' : (process.env.API_HOST ?? '127.0.0.1');
if (args.has('--lan')) process.env.API_HOST = host;
const port = Number(process.env.API_PORT ?? 3333);

// Atualizou o código e esqueceu do "pnpm db:migrate"? A API aplica as migrations pendentes ao iniciar.
if (process.env.AUTO_MIGRATE !== 'false') {
  try {
    await runMigrations(getDb());
  } catch (err) {
    console.error('✖ Não foi possível atualizar o banco (migrations). O Postgres está rodando? (docker compose up -d)\n', err);
    process.exit(1);
  }
}

const app = await buildApp({ serveWeb: args.has('--serve-web') || process.env.SERVE_WEB === '1' });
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
if (host === '0.0.0.0') {
  const { networkInterfaces } = await import('node:os');
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  app.log.info(`Flowdeck na rede: ${ips.map((ip) => `http://${ip}:${port}`).join('  ') || '(sem IP de rede)'} — defina a senha em Dados → Acesso pela rede`);
}
const stopRoutines = startRoutineScheduler(app.db, app.log);
const stopBackups = startBackupScheduler(app.db, app.log);
stopScheduler = () => {
  stopRoutines();
  stopBackups();
};
// Anexos de cards/quadros excluídos: o banco remove a linha (cascade), aqui limpamos o arquivo
sweepOrphanAttachments(app.db)
  .then((n) => n && app.log.info(`${n} arquivo(s) de anexo órfão(s) removido(s)`))
  .catch((err) => app.log.warn({ err }, 'falha ao limpar anexos órfãos'));
app.log.info(`Docs em http://${host}:${port}/docs`);
