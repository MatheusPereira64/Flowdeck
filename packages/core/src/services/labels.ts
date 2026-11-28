import { eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { labels } from '../schema.js';
import { createLabelSchema, updateLabelSchema, type CreateLabelInput } from '../validation.js';
import { getBoardOrThrow } from './boards.js';

export async function createLabel(db: Db, boardId: string, input: CreateLabelInput) {
  const data = createLabelSchema.parse(input);
  await getBoardOrThrow(db, boardId);
  const [label] = await db.insert(labels).values({ boardId, ...data }).returning();
  return label!;
}

export async function updateLabel(db: Db, id: string, input: Partial<CreateLabelInput>) {
  const data = updateLabelSchema.parse(input);
  const [label] = await db.update(labels).set(data).where(eq(labels.id, id)).returning();
  if (!label) throw new NotFoundError('Etiqueta', id);
  return label;
}

export async function deleteLabel(db: Db, id: string) {
  const [label] = await db.delete(labels).where(eq(labels.id, id)).returning({ id: labels.id });
  if (!label) throw new NotFoundError('Etiqueta', id);
}
