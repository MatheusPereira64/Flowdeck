import { closeDb, getDb } from './db.js';
import { createBoard, getBoardDetail } from './services/boards.js';
import { createCard } from './services/cards.js';
import { createLabel } from './services/labels.js';
import { createPlanTree, addPlanNode } from './services/planTrees.js';

const db = getDb();
const board = await createBoard(db, { name: 'Rotina pessoal', description: 'Tarefas do dia a dia', color: '#0ea5e9' });
const detail = await getBoardDetail(db, board.id);
const [todo, doing] = detail.columns;
const casa = await createLabel(db, board.id, { name: 'Casa', color: '#f59e0b' });
const estudo = await createLabel(db, board.id, { name: 'Estudo', color: '#8b5cf6' });
const tomorrow = new Date(Date.now() + 86_400_000).toISOString();

await createCard(db, todo!.id, { title: 'Pagar contas do mês', priority: 'high', dueDate: tomorrow, labelIds: [casa.id] });
await createCard(db, todo!.id, {
  title: 'Estudar arquitetura de agentes',
  priority: 'medium',
  labelIds: [estudo.id],
  checklist: [
    { id: '1', text: 'Ler docs do MCP', done: true },
    { id: '2', text: 'Criar primeira ferramenta', done: false },
  ],
});
await createCard(db, doing!.id, { title: 'Montar o Kanban local', priority: 'urgent' });

const tree = await createPlanTree(db, { name: 'Plano: Kanban local', description: 'Roadmap do app' });
const { node: root } = await addPlanNode(db, tree.id, { label: 'Kanban local v1', status: 'doing' });
await addPlanNode(db, tree.id, { label: 'Quadros e cards', parentId: root.id, status: 'done' });
await addPlanNode(db, tree.id, { label: 'Desenho (Excalidraw)', parentId: root.id, status: 'doing' });
await addPlanNode(db, tree.id, { label: 'MCP para agentes', parentId: root.id });

console.log('✔ dados de exemplo criados');
await closeDb();
