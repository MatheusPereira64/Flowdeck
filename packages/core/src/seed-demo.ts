/**
 * Dados de demonstração (usados nas capturas do README).
 * Uso: pnpm db:seed:demo — recomendado num banco vazio.
 */
import { closeDb, getDb } from './db.js';
import { addPlanNode, createPlanTree, updatePlanNode } from './services/planTrees.js';
import { buildElements, flowchartSpecs, mindmapSpecs } from './agent/excalidraw.js';
import { createAgent, listAgents } from './services/agents.js';
import { createBoard, getBoardDetail } from './services/boards.js';
import { createCard } from './services/cards.js';
import { addChatMessage, createConversation } from './services/chat.js';
import { addComment } from './services/comments.js';
import { createDocument } from './services/documents.js';
import { createDrawing } from './services/drawings.js';
import { createLabel } from './services/labels.js';
import { updateColumn } from './services/columns.js';

const db = getDb();
const day = (offset: number, hour = 18) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const check = (...items: [string, boolean][]) => items.map(([text, done], i) => ({ id: `c${i}-${text.length}`, text, done }));

async function board(name: string, opts: { description: string; color: string; background: string; columns: string[]; colors: string[] }) {
  const b = await createBoard(db, { name, description: opts.description, color: opts.color, background: opts.background, columns: opts.columns });
  const detail = await getBoardDetail(db, b.id);
  for (const [i, c] of detail.columns.entries()) await updateColumn(db, c.id, { color: opts.colors[i] });
  return { id: b.id, cols: Object.fromEntries(detail.columns.map((c) => [c.name, c.id])) as Record<string, string> };
}

// ---------- Projeto Flowdeck ----------
const proj = await board('Projeto Flowdeck', {
  description: 'Roadmap do app: quadros, agentes e documentos',
  color: '#8b5cf6',
  background: 'grad:aurora',
  columns: ['Backlog', 'A fazer', 'Em andamento', 'Em revisão', 'Concluído'],
  colors: ['#64748b', '#0ea5e9', '#f59e0b', '#8b5cf6', '#22c55e'],
});
const [fe, be, ia, docsL] = await Promise.all([
  createLabel(db, proj.id, { name: 'Frontend', color: '#14b8a6' }),
  createLabel(db, proj.id, { name: 'Backend', color: '#3b82f6' }),
  createLabel(db, proj.id, { name: 'IA', color: '#ec4899' }),
  createLabel(db, proj.id, { name: 'Docs', color: '#f59e0b' }),
]);
await createCard(db, proj.cols['Backlog']!, { title: 'Busca global com Ctrl+K', labelIds: [fe.id], priority: 'medium' });
await createCard(db, proj.cols['Backlog']!, { title: 'Exportar dados em JSON e Markdown', labelIds: [be.id], priority: 'low' });
await createCard(db, proj.cols['Backlog']!, { title: 'Dashboard de produtividade', labelIds: [fe.id, be.id] });
const rec = await createCard(db, proj.cols['A fazer']!, {
  title: 'Cards recorrentes',
  description: 'Repetir cards por dia, semana ou mês. Ao concluir, cria a próxima ocorrência.',
  labelIds: [be.id, fe.id],
  priority: 'high',
  color: '#0ea5e9',
  dueDate: day(3),
  checklist: check(['Modelar regra de recorrência', false], ['Gerar próxima ocorrência', false], ['UI no card', false]),
});
await createCard(db, proj.cols['A fazer']!, { title: 'Visão "Meu dia"', labelIds: [fe.id], priority: 'high', dueDate: day(5) });
await createCard(db, proj.cols['Em andamento']!, {
  title: 'Agente revisor semanal',
  description: 'Toda sexta: resumo do que avançou, o que está parado e sugestões de prioridade.',
  labelIds: [ia.id],
  priority: 'urgent',
  color: '#ec4899',
  startDate: day(-2, 9),
  dueDate: day(1),
  checklist: check(['Prompt do revisor', true], ['Agendador interno', true], ['Gerar documento', false]),
});
await createCard(db, proj.cols['Em andamento']!, { title: 'Streaming das respostas do chat', labelIds: [ia.id, be.id], priority: 'medium', dueDate: day(6) });
await createCard(db, proj.cols['Em revisão']!, { title: 'Tela do card estilo Trello', labelIds: [fe.id], color: '#14b8a6', checklist: check(['Capa', true], ['Checklist', true], ['Comentários', true]) });
await createCard(db, proj.cols['Concluído']!, { title: 'Chat com agente e voz', labelIds: [ia.id] });
await createCard(db, proj.cols['Concluído']!, { title: 'Servidor MCP', labelIds: [be.id, ia.id] });
await createCard(db, proj.cols['Concluído']!, { title: 'README com capturas', labelIds: [docsL.id] });
await addComment(db, rec.id, { content: 'Sugestão: começar por semanal e mensal, que cobrem a maioria das rotinas.' }, 'agent:planejador');
await addComment(db, rec.id, { content: 'Combinado, vou incluir também "dias úteis".' });

// ---------- Rotina pessoal ----------
const rot = await board('Rotina pessoal', {
  description: 'Casa, saúde, finanças e o dia a dia',
  color: '#0ea5e9',
  background: 'grad:ocean',
  columns: ['Backlog', 'Esta semana', 'Hoje', 'Feito'],
  colors: ['#64748b', '#0ea5e9', '#f97316', '#22c55e'],
});
const [casa, saude, fin] = await Promise.all([
  createLabel(db, rot.id, { name: 'Casa', color: '#f59e0b' }),
  createLabel(db, rot.id, { name: 'Saúde', color: '#22c55e' }),
  createLabel(db, rot.id, { name: 'Finanças', color: '#ef4444' }),
]);
await createCard(db, rot.cols['Hoje']!, { title: 'Pagar contas do mês', labelIds: [fin.id], priority: 'high', color: '#ef4444', dueDate: day(0, 20), checklist: check(['Luz', true], ['Internet', true], ['Água', false]) });
await createCard(db, rot.cols['Hoje']!, { title: 'Treino de pernas', labelIds: [saude.id], dueDate: day(0, 19) });
await createCard(db, rot.cols['Esta semana']!, { title: 'Consulta no dentista', labelIds: [saude.id], dueDate: day(2, 10), color: '#22c55e' });
await createCard(db, rot.cols['Esta semana']!, { title: 'Organizar o home office', labelIds: [casa.id], checklist: check(['Cabos', false], ['Prateleira', false]) });
await createCard(db, rot.cols['Backlog']!, { title: 'Revisar orçamento de dezembro', labelIds: [fin.id], dueDate: day(8) });
await createCard(db, rot.cols['Backlog']!, { title: 'Trocar filtro do ar-condicionado', labelIds: [casa.id], dueDate: day(-1) });
await createCard(db, rot.cols['Feito']!, { title: 'Mercado da semana', labelIds: [casa.id] });

// ---------- Estudos ----------
const est = await board('Estudos', {
  description: 'IA, arquitetura e inglês',
  color: '#22c55e',
  background: 'grad:forest',
  columns: ['Quero aprender', 'Estudando', 'Praticando', 'Dominado'],
  colors: ['#64748b', '#0ea5e9', '#f59e0b', '#22c55e'],
});
await createCard(db, est.cols['Estudando']!, { title: 'Agentes com MCP', priority: 'high', dueDate: day(4), checklist: check(['Ler a especificação', true], ['Criar um servidor', true], ['Publicar exemplo', false]) });
await createCard(db, est.cols['Quero aprender']!, { title: 'RAG com PostgreSQL + pgvector' });
await createCard(db, est.cols['Praticando']!, { title: 'System design: filas e workers' });

// ---------- Documentos ----------
await createDocument(db, {
  title: 'Visão do Flowdeck',
  emoji: '🚀',
  pinned: true,
  tags: ['projeto', 'produto'],
  boardId: proj.id,
  content: `# Objetivo
Um espaço **local** para organizar rotina e projetos, onde agentes de IA trabalham junto com você.

## Princípios
- Seus dados ficam no seu computador
- Tudo que você faz, o agente também consegue fazer (e vice-versa)
- Rápido de capturar: voz, chat ou um clique

## Próximas etapas
- [x] Quadros, lista e calendário
- [x] Chat com agentes e voz
- [ ] Cards recorrentes
- [ ] Visão "Meu dia"
- [ ] Agente revisor semanal`,
});
await createDocument(db, { title: 'Ideias de features', emoji: '💡', tags: ['ideias'], content: '# Ideias\n- Modo foco (Pomodoro)\n- Integração com Google Calendar\n- Importar do Trello' });
await createDocument(db, { title: 'Reunião de planejamento', emoji: '🗓️', tags: ['reunião'], content: '# Planejamento\n\n**Decisões:** priorizar rotina antes de dashboards.\n\n## Ações\n- [ ] Desenhar fluxo de recorrência' });

// ---------- Árvore de planos ----------
const tree = await createPlanTree(db, { name: 'Lançar o Flowdeck v1', description: 'Do MVP ao lançamento' });
const { node: root } = await addPlanNode(db, tree.id, { label: 'Flowdeck v1', status: 'doing' });
const branches: [string, 'todo' | 'doing' | 'done', string[]][] = [
  ['Produto', 'done', ['Quadros', 'Documentos']],
  ['Agentes', 'doing', ['Chat e voz', 'Revisor semanal']],
  ['Lançamento', 'todo', ['README', 'Vídeo demo']],
];
for (const [label, status, kids] of branches) {
  const { node } = await addPlanNode(db, tree.id, { label, status, parentId: root.id });
  for (const k of kids) {
    const { node: child } = await addPlanNode(db, tree.id, { label: k, parentId: node.id, status: status === 'done' ? 'done' : 'todo' });
    if (k === 'Chat e voz' || k === 'README') await updatePlanNode(db, tree.id, child.id, { status: 'done' });
  }
}

// ---------- Desenho ----------
const flow = buildElements(flowchartSpecs(['Você fala', 'Transcrição (pt-BR)', 'Agente entendeu?', 'Executa ferramentas', 'Quadros atualizados'], 'vertical', { x: 0, y: 0 }));
const mind = buildElements(
  mindmapSpecs(
    'Flowdeck',
    [
      { label: 'Quadros', children: ['Kanban', 'Lista', 'Calendário'] },
      { label: 'Agentes', children: ['Chat', 'Voz', 'MCP'] },
      { label: 'Documentos', children: ['Markdown'] },
      { label: 'Planos', children: ['Árvores'] },
    ],
    { x: 1000, y: 380 },
  ),
);
await createDrawing(db, { name: 'Fluxo do agente por voz', scene: { elements: [...flow, ...mind], appState: { viewBackgroundColor: '#ffffff' }, files: {} } });

// ---------- Agentes e conversa ----------
await listAgents(db);
await createAgent(db, {
  name: 'Planejador',
  emoji: '🗺️',
  color: '#0ea5e9',
  description: 'Transforma objetivos em árvores de planos e cards',
  instructions: 'Quebre objetivos em árvores de planos com 3 a 6 etapas.',
  tools: ['list_boards', 'get_board', 'create_card', 'list_plan_trees', 'get_plan_tree', 'create_plan_tree', 'add_plan_node', 'update_plan_node'],
});
await createAgent(db, { name: 'Secretária da rotina', emoji: '📅', color: '#22c55e', description: 'Cuida de prazos, prioridades e da agenda da semana' });
const conv = await createConversation(db, { title: 'Organizar a semana' });
await addChatMessage(db, conv.id, { role: 'user', content: 'Tenho dentista na segunda às 10h e preciso pagar as contas hoje. Organiza isso pra mim e me mostra o que vence essa semana.' });
await addChatMessage(db, conv.id, {
  role: 'assistant',
  content:
    'Pronto! Criei "Consulta no dentista" para segunda às 10h em Esta semana e movi "Pagar contas do mês" para Hoje com prazo às 20h.\n\nVencem esta semana: Pagar contas (hoje), Agente revisor semanal (amanhã), Cards recorrentes e Agentes com MCP. Atenção: "Trocar filtro do ar-condicionado" está atrasado.',
  toolCalls: [
    { name: 'create_card', args: { title: 'Consulta no dentista' }, ok: true, summary: `{"boardId":"${rot.id}"}` },
    { name: 'move_card', args: { column: 'Hoje' }, ok: true, summary: `{"boardId":"${rot.id}"}` },
    { name: 'upcoming_deadlines', args: { days: 7 }, ok: true, summary: '[...]' },
  ],
});
await addChatMessage(db, conv.id, { role: 'user', content: 'Desenha o fluxo de como o agente de voz funciona' });
await addChatMessage(db, conv.id, {
  role: 'assistant',
  content: 'Desenhei o fluxograma "Fluxo do agente por voz" com as 5 etapas, da fala até os quadros atualizados.',
  toolCalls: [{ name: 'draw_flowchart', args: { title: 'Fluxo do agente por voz' }, ok: true, summary: '{"url":"/drawings"}' }],
});

console.log('✔ dados de demonstração criados');
await closeDb();
