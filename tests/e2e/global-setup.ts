import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { resolve } from 'node:path';

/** Banco de e2e limpo e migrado. Nunca toca no banco "kanban" do dia a dia. */
export default async function setup() {
  const url = process.env.E2E_DATABASE_URL ?? 'postgres://kanban:kanban@localhost:5434/kanban_e2e';
  const name = new URL(url).pathname.slice(1);
  if (name === 'kanban') throw new Error('Use um banco separado para os testes e2e');
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists "${name}" with (force)`).catch(() => {});
  await admin.unsafe(`create database "${name}"`).catch(() => {});
  await admin.end();
  const client = postgres(url, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: resolve(process.cwd(), 'packages/core/drizzle') });
  await client.end();
}
