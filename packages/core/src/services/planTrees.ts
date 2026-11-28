import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { planTrees, type PlanEdge, type PlanNode, type PlanNodeStatus } from '../schema.js';
import {
  createPlanTreeSchema,
  updatePlanTreeSchema,
  type CreatePlanTreeInput,
  type UpdatePlanTreeInput,
} from '../validation.js';

export async function listPlanTrees(db: Db) {
  const rows = await db.select().from(planTrees).orderBy(desc(planTrees.updatedAt));
  return rows.map(({ nodes, edges, ...rest }) => ({
    ...rest,
    nodeCount: nodes.length,
    doneCount: nodes.filter((n) => n.data.status === 'done').length,
  }));
}

export async function getPlanTree(db: Db, id: string) {
  const [t] = await db.select().from(planTrees).where(eq(planTrees.id, id));
  if (!t) throw new NotFoundError('Árvore de planos', id);
  return t;
}

export async function createPlanTree(db: Db, input: CreatePlanTreeInput) {
  const data = createPlanTreeSchema.parse(input);
  const [t] = await db
    .insert(planTrees)
    .values({
      name: data.name,
      description: data.description ?? '',
      boardId: data.boardId ?? null,
      nodes: data.nodes ?? [],
      edges: data.edges ?? [],
    })
    .returning();
  return t!;
}

export async function updatePlanTree(db: Db, id: string, input: UpdatePlanTreeInput) {
  const data = updatePlanTreeSchema.parse(input);
  const [t] = await db.update(planTrees).set(data).where(eq(planTrees.id, id)).returning();
  if (!t) throw new NotFoundError('Árvore de planos', id);
  return t;
}

export async function deletePlanTree(db: Db, id: string) {
  const [t] = await db.delete(planTrees).where(eq(planTrees.id, id)).returning({ id: planTrees.id });
  if (!t) throw new NotFoundError('Árvore de planos', id);
}

/**
 * Adiciona um nó (opcionalmente como filho de `parentId`). Pensado para agentes:
 * a posição é calculada abaixo do pai, ao lado dos irmãos.
 */
export async function addPlanNode(
  db: Db,
  treeId: string,
  input: { label: string; parentId?: string; status?: PlanNodeStatus; notes?: string; cardId?: string | null },
) {
  const tree = await getPlanTree(db, treeId);
  const parent = input.parentId ? tree.nodes.find((n) => n.id === input.parentId) : undefined;
  if (input.parentId && !parent) throw new NotFoundError('Nó', input.parentId);
  const siblings = parent ? tree.edges.filter((e) => e.source === parent.id).length : 0;
  const node: PlanNode = {
    id: randomUUID(),
    type: 'plan',
    position: parent
      ? { x: parent.position.x + siblings * 240, y: parent.position.y + 140 }
      : { x: tree.nodes.length * 260, y: 0 },
    data: { label: input.label, status: input.status ?? 'todo', notes: input.notes, cardId: input.cardId ?? null },
  };
  const edges: PlanEdge[] = parent
    ? [...tree.edges, { id: `${parent.id}->${node.id}`, source: parent.id, target: node.id }]
    : tree.edges;
  const updated = await updatePlanTree(db, treeId, { nodes: [...tree.nodes, node], edges });
  return { node, tree: updated };
}

export async function updatePlanNode(
  db: Db,
  treeId: string,
  nodeId: string,
  patch: Partial<PlanNode['data']>,
) {
  const tree = await getPlanTree(db, treeId);
  let found = false;
  const nodes = tree.nodes.map((n) => {
    if (n.id !== nodeId) return n;
    found = true;
    return { ...n, data: { ...n.data, ...patch } };
  });
  if (!found) throw new NotFoundError('Nó', nodeId);
  return updatePlanTree(db, treeId, { nodes });
}
