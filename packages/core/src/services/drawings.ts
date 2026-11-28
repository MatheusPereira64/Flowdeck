import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { drawings } from '../schema.js';
import {
  createDrawingSchema,
  updateDrawingSchema,
  type CreateDrawingInput,
  type UpdateDrawingInput,
} from '../validation.js';

/** Lista sem a cena (pode ser grande). */
export async function listDrawings(db: Db) {
  return db
    .select({
      id: drawings.id,
      name: drawings.name,
      boardId: drawings.boardId,
      createdAt: drawings.createdAt,
      updatedAt: drawings.updatedAt,
    })
    .from(drawings)
    .orderBy(desc(drawings.updatedAt));
}

export async function getDrawing(db: Db, id: string) {
  const [d] = await db.select().from(drawings).where(eq(drawings.id, id));
  if (!d) throw new NotFoundError('Desenho', id);
  return d;
}

export async function createDrawing(db: Db, input: CreateDrawingInput) {
  const data = createDrawingSchema.parse(input);
  const [d] = await db
    .insert(drawings)
    .values({ name: data.name, boardId: data.boardId ?? null, scene: data.scene ?? {} })
    .returning();
  return d!;
}

export async function updateDrawing(db: Db, id: string, input: UpdateDrawingInput) {
  const data = updateDrawingSchema.parse(input);
  const [d] = await db.update(drawings).set(data).where(eq(drawings.id, id)).returning();
  if (!d) throw new NotFoundError('Desenho', id);
  return d;
}

export async function deleteDrawing(db: Db, id: string) {
  const [d] = await db.delete(drawings).where(eq(drawings.id, id)).returning({ id: drawings.id });
  if (!d) throw new NotFoundError('Desenho', id);
}
