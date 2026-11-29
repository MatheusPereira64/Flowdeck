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

export type DbChange = { t: string; op: 'insert' | 'update' | 'delete'; id?: string | null; b?: string | null; c?: string | null; d?: string | null; cv?: string | null };

/**
 * Escuta o canal flowdeck_changes (triggers do banco). Funciona para alterações de qualquer processo:
 * API, servidor MCP, rotinas. Retorna uma função para parar.
 */
export async function listenChanges(onChange: (c: DbChange) => void): Promise<() => Promise<void>> {
  getDb();
  const sub = await client!.listen('flowdeck_changes', (payload) => {
    try {
      onChange(JSON.parse(payload) as DbChange);
    } catch {
      /* payload inválido: ignora */
    }
  });
  return () => sub.unlisten();
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
  db = null;
}
