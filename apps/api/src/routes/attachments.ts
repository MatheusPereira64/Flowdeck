import multipart from '@fastify/multipart';
import {
  MAX_ATTACHMENT_BYTES,
  addAttachment,
  deleteAttachment,
  isInlineSafe,
  listAttachments,
  readAttachmentFile,
  uuidParam,
} from '@kanban/core';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

const opts = { schema: { tags: ['attachments'] } };

/** Content-Disposition com nome em UTF-8 (RFC 6266/5987). */
function disposition(kind: 'inline' | 'attachment', filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

async function readUpload(req: FastifyRequest) {
  const file = await req.file({ limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } });
  if (!file) throw Object.assign(new Error('Envie um arquivo no campo "file"'), { statusCode: 400 });
  const data = await file.toBuffer();
  if (file.file.truncated) throw Object.assign(new Error('Arquivo maior que 25 MB'), { statusCode: 413 });
  return { filename: file.filename, mime: file.mimetype, data };
}

export const attachmentRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  await app.register(multipart);

  app.get('/cards/:id/attachments', opts, async (req) => listAttachments(db, { cardId: uuidParam.parse(req.params).id }));
  app.post('/cards/:id/attachments', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const row = await addAttachment(db, { cardId: id }, await readUpload(req), req.actor);
    return reply.status(201).send(row);
  });

  app.get('/documents/:id/attachments', opts, async (req) => listAttachments(db, { documentId: uuidParam.parse(req.params).id }));
  app.post('/documents/:id/attachments', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const row = await addAttachment(db, { documentId: id }, await readUpload(req), req.actor);
    return reply.status(201).send(row);
  });

  /** ?download=1 força o download. Tipos não seguros (HTML, SVG...) são sempre baixados. */
  app.get('/attachments/:id/file', opts, async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const { attachment: a, data } = await readAttachmentFile(db, id);
    const download = (req.query as { download?: string }).download === '1';
    const inline = !download && isInlineSafe(a.mime);
    return reply
      .header('Content-Type', inline ? a.mime : 'application/octet-stream')
      .header('Content-Disposition', disposition(inline ? 'inline' : 'attachment', a.filename))
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
      .header('Cache-Control', 'private, max-age=31536000, immutable')
      .header('Cross-Origin-Resource-Policy', 'same-site')
      .send(data);
  });

  app.delete('/attachments/:id', opts, async (req, reply) => {
    await deleteAttachment(db, uuidParam.parse(req.params).id, req.actor);
    return reply.status(204).send();
  });
};
