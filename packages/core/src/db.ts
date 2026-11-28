import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { requireEnv } from './env.js';
import * as schema from './schema.js';

export type Db = PostgresJsDatabase<typeof schema>;

let client: postgres.Sql | null = null;
let db: Db | null = null;

export function getDb(): Db {
  if (!db) {
    client = postgres(requireEnv('DATABASE_URL'), { max: 10, onnotice: () => {} });
    db = drizzle(client, { schema });
  }
  return db;
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
  db = null;
}
