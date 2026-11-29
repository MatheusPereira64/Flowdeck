import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Banco separado para testes (nunca o seu "kanban"). */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://kanban:kanban@localhost:5434/kanban_test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.ATTACHMENTS_DIR ??= mkdtempSync(join(tmpdir(), 'flowdeck-att-'));
process.env.BACKUP_DIR ??= mkdtempSync(join(tmpdir(), 'flowdeck-bkp-'));
