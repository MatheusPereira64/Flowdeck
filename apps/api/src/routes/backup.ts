import {
  backupPath,
  boardToMarkdown,
  decodeBackup,
  encodeBackup,
  exportAll,
  getBackupSettings,
  getBoardDetail,
  getDocument,
  getSetting,
  listBackups,
  restoreAll,
  runBackup,
  saveBackupSettings,
  uuidParam,
} from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const opts = { schema: { tags: ['backup'] } };

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80) || 'flowdeck';
const disposition = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

export const backupRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** Download de um backup completo agora (.json.gz). ?secrets=1 inclui chaves de API. */
  app.get('/backup/export', opts, async (req, reply) => {
    const q = z.object({ secrets: z.enum(['0', '1']).optional(), files: z.enum(['0', '1']).optional() }).parse(req.query);
    const data = encodeBackup(await exportAll(db, { includeSecrets: q.secrets === '1', includeFiles: q.files !== '0' }));
    return reply.header('Content-Type', 'application/gzip').header('Content-Disposition', disposition(`flowdeck-${stamp()}.json.gz`)).send(data);
  });

  /** Restaura (substitui tudo). Antes, salva um backup automático do estado atual. */
  app.post('/backup/restore', opts, async (req) => {
    const file = await req.file({ limits: { fileSize: 500 * 1024 * 1024, files: 1 } });
    if (!file) throw Object.assign(new Error('Envie o arquivo de backup no campo "file"'), { statusCode: 400 });
    const buf = await file.toBuffer();
    if (file.file.truncated) throw Object.assign(new Error('Backup maior que 500 MB'), { statusCode: 413 });
    const backup = decodeBackup(buf);
    const safety = await runBackup(db, { reason: 'antes de restaurar' });
    const result = await restoreAll(db, backup);
    req.log.info({ safety: safety.name, counts: result.counts }, 'backup restaurado');
    return { ...result, safetyBackup: safety.name, exportedAt: backup.exportedAt };
  });

  app.get('/backups', opts, async () => {
    const [files, settings, state] = await Promise.all([listBackups(), getBackupSettings(db), getSetting<Record<string, unknown>>(db, 'backup_state')]);
    return { files, settings, state };
  });
  app.post('/backups', opts, async (_req, reply) => reply.status(201).send(await runBackup(db, { reason: 'manual' })));
  app.get('/backups/:name', opts, async (req, reply) => {
    const { name } = z.object({ name: z.string() }).parse(req.params);
    const data = await readFile(backupPath(name)).catch(() => {
      throw Object.assign(new Error('Backup não encontrado'), { statusCode: 404 });
    });
    return reply.header('Content-Type', 'application/gzip').header('Content-Disposition', disposition(name)).send(data);
  });
  app.post('/backups/:name/restore', opts, async (req) => {
    const { name } = z.object({ name: z.string() }).parse(req.params);
    const backup = decodeBackup(await readFile(backupPath(name)));
    const safety = await runBackup(db, { reason: 'antes de restaurar' });
    return { ...(await restoreAll(db, backup)), safetyBackup: safety.name, exportedAt: backup.exportedAt };
  });
  app.put('/backups/settings', opts, async (req) =>
    saveBackupSettings(
      db,
      z
        .object({ enabled: z.boolean().optional(), intervalHours: z.number().optional(), keep: z.number().optional(), includeSecrets: z.boolean().optional() })
        .parse(req.body),
    ),
  );

  // Markdown
  app.get('/boards/:id/export.md', opts, async (req, reply) => {
    const board = await getBoardDetail(db, uuidParam.parse(req.params).id);
    return reply
      .header('Content-Type', 'text/markdown; charset=utf-8')
      .header('Content-Disposition', disposition(`${safeName(board.name)}.md`))
      .send(boardToMarkdown(board));
  });
  app.get('/documents/:id/export.md', opts, async (req, reply) => {
    const doc = await getDocument(db, uuidParam.parse(req.params).id);
    const tags = doc.tags.length ? `\n\n${doc.tags.map((t) => `#${t}`).join(' ')}` : '';
    return reply
      .header('Content-Type', 'text/markdown; charset=utf-8')
      .header('Content-Disposition', disposition(`${safeName(doc.title)}.md`))
      .send(`# ${doc.title}${tags}\n\n${doc.content}`);
  });
};
