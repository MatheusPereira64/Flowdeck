import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { documents } from '../schema.js';
import { createDocumentSchema, documentQuerySchema, updateDocumentSchema } from '../validation.js';
import type { z } from 'zod';

const escapeLike = (s: string) => `%${s.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;

/** Texto corrido para prévia (remove marcação Markdown básica). */
function excerpt(md: string, len = 180) {
  const plain = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\-[\]()!|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > len ? `${plain.slice(0, len)}…` : plain;
}

export async function listDocuments(db: Db, query: z.input<typeof documentQuerySchema> = {}) {
  const q = documentQuerySchema.parse(query);
  const conds: SQL[] = [];
  if (q.q) conds.push(or(ilike(documents.title, escapeLike(q.q)), ilike(documents.content, escapeLike(q.q)))!);
  if (q.tag) conds.push(sql`${documents.tags} @> ${JSON.stringify([q.tag])}::jsonb`);
  if (q.boardId) conds.push(eq(documents.boardId, q.boardId));
  const rows = await db
    .select()
    .from(documents)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(documents.pinned), desc(documents.updatedAt))
    .limit(300);
  return rows.map(({ content, ...rest }) => ({ ...rest, excerpt: excerpt(content) }));
}

export async function getDocument(db: Db, id: string) {
  const [d] = await db.select().from(documents).where(eq(documents.id, id));
  if (!d) throw new NotFoundError('Documento', id);
  return d;
}

export async function createDocument(db: Db, input: z.input<typeof createDocumentSchema>) {
  const data = createDocumentSchema.parse(input);
  const [d] = await db.insert(documents).values(data).returning();
  return d!;
}

export async function updateDocument(db: Db, id: string, input: z.input<typeof updateDocumentSchema>) {
  const data = updateDocumentSchema.parse(input);
  const [d] = await db.update(documents).set(data).where(eq(documents.id, id)).returning();
  if (!d) throw new NotFoundError('Documento', id);
  return d;
}

export async function deleteDocument(db: Db, id: string) {
  const [d] = await db.delete(documents).where(eq(documents.id, id)).returning({ id: documents.id });
  if (!d) throw new NotFoundError('Documento', id);
}

export async function listDocumentTags(db: Db) {
  const rows = await db.execute<{ tag: string; count: number }>(
    sql`select tag, count(*)::int as count from ${documents}, jsonb_array_elements_text(${documents.tags}) as tag group by tag order by count desc, tag`,
  );
  return [...rows];
}
