import { closeDb, getDb } from './db.js';
import { runMigrations } from './migrations.js';

await runMigrations(getDb());
console.log('✔ migrations aplicadas');
await closeDb();
