import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { resolve } from 'node:path';
import { TEST_DATABASE_URL } from './env.js';

/** Cria o banco de teste (se faltar) e aplica as migrations uma vez antes de tudo. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^[\w-]+$/.test(name) || name === 'kanban') throw new Error(`Banco de teste inválido: "${name}" (use um banco só para testes)`);
  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  try {
    const [exists] = await admin`select 1 from pg_database where datname = ${name}`;
    if (!exists) await admin.unsafe(`create database "${name}"`);
  } catch {
    /* sem permissão para criar: assume que já existe (ex.: CI) */
  } finally {
    await admin.end();
  }
  const client = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: resolve(import.meta.dirname, '../drizzle') });
  await client.end();
}
