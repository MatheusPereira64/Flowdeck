import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './db.js';

/** Aplica as migrations pendentes (idempotente: as já aplicadas são puladas). */
export async function runMigrations(db: Db) {
  const folder = resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle');
  await migrate(db, { migrationsFolder: folder });
}
