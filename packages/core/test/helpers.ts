import { sql } from 'drizzle-orm';
import { createBoard, getBoardDetail, getDb, type Db } from '../src/index.js';

export const db: Db = getDb();

const TABLES = [
  'pending_actions', 'chat_messages', 'chat_conversations', 'agent_routines', 'agents', 'activity', 'plan_trees', 'drawings',
  'automations', 'attachments', 'card_comments', 'card_dependencies', 'card_labels', 'cards', 'labels', 'columns', 'documents', 'boards', 'app_settings',
];

/** Banco vazio no início de cada teste. */
export async function resetDb() {
  await db.execute(sql.raw(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`));
}

/** Quadro com colunas A fazer / Fazendo / Concluído (esta última marcada como concluída). */
export async function makeBoard(name = 'Teste') {
  const b = await createBoard(db, { name, columns: ['A fazer', 'Fazendo', 'Concluído'] });
  const detail = await getBoardDetail(db, b.id);
  const [todo, doing, done] = detail.columns;
  return { board: detail, todo: todo!, doing: doing!, done: done! };
}
