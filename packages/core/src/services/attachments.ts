import { and, eq, inArray, sql } from 'drizzle-orm';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Db } from '../db.js';
import { attachmentsDir } from '../env.js';
import { DomainError, NotFoundError } from '../errors.js';
import { attachments, cards, documents } from '../schema.js';
import { logActivity, type Actor } from './activity.js';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Tipos exibidos dentro do app; todo o resto é sempre baixado (evita HTML/SVG executando na origem do app). */
const INLINE_SAFE = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|text\/plain)$/;
export const isInlineSafe = (mime: string) => INLINE_SAFE.test(mime);
export const isImage = (mime: string) => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(mime);

const TEXT_LIKE = /^(text\/|application\/(json|xml|x-yaml|yaml|csv|javascript|typescript|sql|x-sh))/;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|log|ini|toml|sql|js|ts|tsx|jsx|py|java|kt|cs|html|css)$/i;

/** Nome seguro para exibir/baixar (sem caminho, sem caracteres de controle). */
export function cleanFilename(name: string) {
  const base = basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'arquivo').slice(0, 200);
}

const fileOf = (id: string) => join(attachmentsDir(), id);

export async function addAttachment(
  db: Db,
  target: { cardId?: string; documentId?: string },
  file: { filename: string; mime: string; data: Buffer },
  actor: Actor = 'user',
) {
  if (!target.cardId === !target.documentId) throw new DomainError('Informe um card ou um documento');
  if (file.data.length === 0) throw new DomainError('Arquivo vazio');
  if (file.data.length > MAX_ATTACHMENT_BYTES) throw new DomainError('Arquivo maior que 25 MB');
  let boardId: string | null = null;
  if (target.cardId) {
    const [c] = await db.select({ id: cards.id, boardId: cards.boardId }).from(cards).where(eq(cards.id, target.cardId));
    if (!c) throw new NotFoundError('Card', target.cardId);
    boardId = c.boardId;
  } else {
    const [d] = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, target.documentId!));
    if (!d) throw new NotFoundError('Documento', target.documentId!);
  }
  const mime = (file.mime || 'application/octet-stream').toLowerCase().split(';')[0]!.trim();
  const [row] = await db
    .insert(attachments)
    .values({ cardId: target.cardId ?? null, documentId: target.documentId ?? null, filename: cleanFilename(file.filename), mime, size: file.data.length })
    .returning();
  await mkdir(attachmentsDir(), { recursive: true });
  try {
    await writeFile(fileOf(row!.id), file.data);
  } catch (err) {
    await db.delete(attachments).where(eq(attachments.id, row!.id));
    throw err;
  }
  if (target.cardId) {
    await logActivity(db, { boardId, cardId: target.cardId, actor, action: 'card.attachment_added', payload: { filename: row!.filename } });
  }
  return row!;
}

export async function getAttachment(db: Db, id: string) {
  const [a] = await db.select().from(attachments).where(eq(attachments.id, id));
  if (!a) throw new NotFoundError('Anexo', id);
  return a;
}

export async function readAttachmentFile(db: Db, id: string) {
  const a = await getAttachment(db, id);
  try {
    return { attachment: a, data: await readFile(fileOf(a.id)) };
  } catch {
    throw new NotFoundError('Arquivo do anexo', id);
  }
}

export async function listAttachments(db: Db, target: { cardId?: string; documentId?: string }) {
  const cond = target.cardId ? eq(attachments.cardId, target.cardId) : eq(attachments.documentId, target.documentId!);
  return db.select().from(attachments).where(cond).orderBy(attachments.createdAt);
}

export async function deleteAttachment(db: Db, id: string, actor: Actor = 'user') {
  const a = await getAttachment(db, id);
  if (a.cardId) {
    const [c] = await db.select({ boardId: cards.boardId }).from(cards).where(eq(cards.id, a.cardId));
    await db.update(cards).set({ coverAttachmentId: null }).where(and(eq(cards.id, a.cardId), eq(cards.coverAttachmentId, id)));
    await logActivity(db, { boardId: c?.boardId ?? null, cardId: a.cardId, actor, action: 'card.attachment_removed', payload: { filename: a.filename } });
  }
  await db.delete(attachments).where(eq(attachments.id, id));
  await rm(fileOf(id), { force: true });
}

/** Contagem de anexos por card (para o ícone 📎 nos cards). */
export async function countAttachmentsByCard(db: Db, cardIds: string[]) {
  if (!cardIds.length) return new Map<string, number>();
  const rows = await db
    .select({ cardId: attachments.cardId, n: sql<number>`count(*)::int` })
    .from(attachments)
    .where(inArray(attachments.cardId, cardIds))
    .groupBy(attachments.cardId);
  return new Map(rows.map((r) => [r.cardId!, r.n]));
}

/** Remove do disco arquivos cujo anexo não existe mais (ex.: card ou quadro excluído). */
export async function sweepOrphanAttachments(db: Db) {
  let files: string[];
  try {
    files = await readdir(attachmentsDir());
  } catch {
    return 0;
  }
  const ids = files.filter((f) => /^[0-9a-f-]{36}$/i.test(f));
  if (!ids.length) return 0;
  const alive = new Set((await db.select({ id: attachments.id }).from(attachments).where(inArray(attachments.id, ids))).map((r) => r.id));
  const orphans = ids.filter((f) => !alive.has(f));
  await Promise.all(orphans.map((f) => rm(join(attachmentsDir(), f), { force: true })));
  return orphans.length;
}

const MAX_TEXT = 20_000;

/**
 * Conteúdo de um anexo para os agentes: texto (txt/md/csv/json...), texto extraído de PDF
 * ou a imagem em base64 (para modelos com visão).
 */
export async function readAttachmentForAgent(db: Db, id: string) {
  const { attachment: a, data } = await readAttachmentFile(db, id);
  const meta = { id: a.id, filename: a.filename, mime: a.mime, size: a.size };
  if (isImage(a.mime)) {
    if (a.size > 5 * 1024 * 1024) return { ...meta, note: 'Imagem grande demais para análise (máx. 5 MB).' };
    return { ...meta, __image: { mime: a.mime, base64: data.toString('base64') } };
  }
  if (a.mime === 'application/pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const t = String(text).trim();
    return { ...meta, pages: totalPages, text: t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}…(truncado)` : t || '(PDF sem texto selecionável — talvez seja escaneado)' };
  }
  if (TEXT_LIKE.test(a.mime) || TEXT_EXT.test(a.filename)) {
    const t = data.toString('utf8');
    return { ...meta, text: t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}…(truncado)` : t };
  }
  return { ...meta, note: 'Formato binário: não é possível ler o conteúdo.' };
}
