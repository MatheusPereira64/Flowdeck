import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, getDb } from './db.js';

const here = dirname(fileURLToPath(import.meta.url));

await migrate(getDb(), { migrationsFolder: resolve(here, '../drizzle') });
console.log('✔ migrations aplicadas');
await closeDb();
