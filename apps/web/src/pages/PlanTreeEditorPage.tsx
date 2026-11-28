import type { PlanEdge, PlanNode, PlanNodeStatus } from '@kanban/core/types';
import { useQuery } from '@tanstack/react-query';
import {
  addEdge,
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowLeft, Link2, Network, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Button, ColorPicker, ErrorBox, inputClass } from '../components/ui';
import { api } from '../lib/api';
import { uid } from '../lib/format';
import { layoutTree } from '../lib/layout';
import type { Theme } from '../lib/appearance';
import { useDebouncedCallback } from '../lib/useDebouncedCallback';

type PlanData = PlanNode['data'];
type FlowNode = Node<PlanData, 'plan'>;

const STATUS: Record<PlanNodeStatus, { label: string; dot: string; ring: string }> = {
  todo: { label: 'A fazer', dot: 'bg-zinc-400', ring: 'border-zinc-300 dark:border-zinc-700' },
  doing: { label: 'Em andamento', dot: 'bg-sky-500', ring: 'border-sky-500/60' },
  done: { label: 'Concluído', dot: 'bg-emerald-500', ring: 'border-emerald-500/60' },
  blocked: { label: 'Bloqueado', dot: 'bg-red-500', ring: 'border-red-500/60' },
};

function PlanNodeView({ data, selected }: NodeProps<FlowNode>) {
  const s = STATUS[data.status];
  return (
    <div
      className={`w-[200px] rounded-lg border-2 bg-white px-3 py-2 text-sm shadow-sm dark:bg-zinc-900 ${s.ring} ${
        selected ? 'ring-2 ring-accent-500 ring-offset-2 dark:ring-offset-zinc-950' : ''
      }`}
      style={data.color ? { borderColor: data.color } : undefined}
    >
      <Handle type="target" position={Position.Top} className="!bg-zinc-400" />
      <div className={`font-medium leading-snug ${data.status === 'done' ? 'text-zinc-400 line-through' : ''}`}>{data.label || 'Sem título'}</div>
      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
        <span className={`size-2 rounded-full ${s.dot}`} /> {s.label}
        {data.cardId && <Link2 className="ml-auto size-3 text-accent-500" aria-label="Ligado a um card" />}
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-zinc-400" />
    </div>
  );
}
const nodeTypes = { plan: PlanNodeView };

const toFlowNode = (n: PlanNode): FlowNode => ({ id: n.id, type: 'plan', position: n.position, data: n.data });
const toFlowEdge = (e: PlanEdge): Edge => ({ id: e.id, source: e.source, target: e.target, label: e.label, type: 'smoothstep' });
const serialize = (nodes: FlowNode[], edges: Edge[]) => ({
  nodes: nodes.map<PlanNode>((n) => ({ id: n.id, type: 'plan', position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, data: n.data })),
  edges: edges.map<PlanEdge>((e) => ({ id: e.id, source: e.source, target: e.target, ...(typeof e.label === 'string' ? { label: e.label } : {}) })),
});

export function PlanTreeEditorPage() {
  const { id = '' } = useParams();
  const tree = useQuery({ queryKey: ['plan-tree', id], queryFn: () => api.planTrees.get(id), staleTime: Infinity, gcTime: 0 });
  if (tree.error) return <ErrorBox error={tree.error} />;
  if (!tree.data) return <div className="p-6 text-sm text-zinc-500">Carregando...</div>;
  return (
    <ReactFlowProvider>
      <Editor key={id} treeId={id} name={tree.data.name} initialNodes={tree.data.nodes} initialEdges={tree.data.edges} />
    </ReactFlowProvider>
  );
}

function Editor({ treeId, name, initialNodes, initialEdges }: { treeId: string; name: string; initialNodes: PlanNode[]; initialEdges: PlanEdge[] }) {
  const { theme } = useOutletContext<{ theme: Theme }>();
  const { fitView, screenToFlowPosition } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initialNodes.map(toFlowNode));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges.map(toFlowEdge));
  const [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const lastSaved = useRef(JSON.stringify(serialize(nodes, edges)));

  const { debounced: save } = useDebouncedCallback((payload: ReturnType<typeof serialize>, json: string) => {
    setState('saving');
    api.planTrees
      .update(treeId, payload)
      .then(() => {
        lastSaved.current = json;
        setState('saved');
      })
      .catch(() => setState('error'));
  }, 700);

  // Autosave: compara a forma persistida (ignora seleção/medidas)
  useEffect(() => {
    const payload = serialize(nodes, edges);
    const json = JSON.stringify(payload);
    if (json !== lastSaved.current) save(payload, json);
  }, [nodes, edges, save]);

  const selected = nodes.filter((n) => n.selected);
  const single = selected.length === 1 ? selected[0]! : null;
  const stats = useMemo(() => {
    const done = nodes.filter((n) => n.data.status === 'done').length;
    return { done, total: nodes.length };
  }, [nodes]);

  const addNode = (parent?: FlowNode) => {
    const nid = uid();
    const childCount = parent ? edges.filter((e) => e.source === parent.id).length : 0;
    const position = parent
      ? { x: parent.position.x + childCount * 230, y: parent.position.y + 130 }
      : screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 3 });
    setNodes((ns) => [
      ...ns.map((n) => ({ ...n, selected: false })),
      { id: nid, type: 'plan', position, selected: true, data: { label: parent ? 'Nova etapa' : 'Novo objetivo', status: 'todo', cardId: null } },
    ]);
    if (parent) setEdges((es) => [...es, { id: `${parent.id}->${nid}`, source: parent.id, target: nid, type: 'smoothstep' }]);
  };

  const removeSelected = () => {
    const ids = new Set(selected.map((n) => n.id));
    setNodes((ns) => ns.filter((n) => !ids.has(n.id)));
    setEdges((es) => es.filter((e) => !ids.has(e.source) && !ids.has(e.target) && !e.selected));
  };

  const autoLayout = () => {
    setNodes((ns) => layoutTree(ns, edges));
    requestAnimationFrame(() => fitView({ padding: 0.2, duration: 300 }));
  };

  const updateData = (nodeId: string, patch: Partial<PlanData>) =>
    setNodes((ns) => ns.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)));

  const onConnect = (c: Connection) => setEdges((es) => addEdge({ ...c, id: `${c.source}->${c.target}`, type: 'smoothstep' }, es));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 text-sm md:px-4 dark:border-zinc-800">
        <Link to="/plans" className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Voltar">
          <ArrowLeft className="size-4" />
        </Link>
        <span className="font-medium">{name}</span>
        <span className="text-xs text-zinc-500">
          {stats.done}/{stats.total} concluídos
        </span>
        <div className="flex flex-wrap gap-1.5 md:ml-4">
          <Button onClick={() => addNode()}>
            <Plus className="size-4" /> Nó raiz
          </Button>
          <Button onClick={() => single && addNode(single)} disabled={!single}>
            <Plus className="size-4" /> Filho
          </Button>
          <Button onClick={autoLayout} disabled={nodes.length === 0}>
            <Network className="size-4" /> Organizar
          </Button>
          <Button variant="danger" onClick={removeSelected} disabled={selected.length === 0}>
            <Trash2 className="size-4" />
          </Button>
        </div>
        <span className={`ml-auto text-xs ${state === 'error' ? 'text-red-500' : 'text-zinc-500'}`}>
          {{ saved: 'Salvo', saving: 'Salvando...', error: 'Erro ao salvar' }[state]}
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeDoubleClick={(_, n) => addNode(n)}
            colorMode={theme}
            fitView
            deleteKeyCode={['Delete', 'Backspace']}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>
        {single && <NodePanel node={single} onChange={(p) => updateData(single.id, p)} onAddChild={() => addNode(single)} />}
      </div>
    </div>
  );
}

function NodePanel({ node, onChange, onAddChild }: { node: FlowNode; onChange: (p: Partial<PlanData>) => void; onAddChild: () => void }) {
  const [cardQuery, setCardQuery] = useState('');
  const cards = useQuery({
    queryKey: ['card-search', cardQuery],
    queryFn: () => api.cards.search({ q: cardQuery, includeCompleted: true, limit: 8 }),
    enabled: cardQuery.trim().length >= 2,
  });
  const linked = useQuery({
    queryKey: ['card', node.data.cardId],
    queryFn: () => api.cards.get(node.data.cardId!),
    enabled: !!node.data.cardId,
    retry: false,
  });

  return (
    <aside className="absolute inset-x-0 bottom-0 z-10 max-h-[55%] space-y-4 overflow-y-auto rounded-t-2xl border-t border-zinc-200 bg-white p-4 text-sm shadow-2xl md:static md:max-h-none md:w-72 md:shrink-0 md:rounded-none md:border-t-0 md:border-l md:shadow-none dark:border-zinc-800 dark:bg-zinc-900 md:dark:bg-transparent">
      <label className="block space-y-1">
        <span className="font-medium">Título</span>
        <input className={inputClass} value={node.data.label} onChange={(e) => onChange({ label: e.target.value })} />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Status</span>
        <select className={inputClass} value={node.data.status} onChange={(e) => onChange({ status: e.target.value as PlanNodeStatus })}>
          {(Object.keys(STATUS) as PlanNodeStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Notas</span>
        <textarea className={inputClass} rows={4} value={node.data.notes ?? ''} onChange={(e) => onChange({ notes: e.target.value })} />
      </label>
      <div className="space-y-1">
        <span className="font-medium">Cor da borda</span>
        <ColorPicker allowNone value={node.data.color ?? null} onChange={(c) => onChange({ color: c ?? undefined })} />
      </div>
      <div className="space-y-1">
        <span className="font-medium">Card vinculado</span>
        {node.data.cardId ? (
          <div className="flex items-center gap-2 rounded-md border border-zinc-200 p-2 dark:border-zinc-800">
            {linked.data ? (
              <Link to={`/boards/${linked.data.boardId}`} className="flex-1 truncate text-accent-500 hover:underline">
                {linked.data.title}
              </Link>
            ) : (
              <span className="flex-1 text-zinc-500">{linked.isLoading ? 'Carregando...' : 'Card não encontrado'}</span>
            )}
            <button className="text-xs text-red-500" onClick={() => onChange({ cardId: null })}>
              Remover
            </button>
          </div>
        ) : (
          <>
            <input className={inputClass} placeholder="Buscar card (2+ letras)" value={cardQuery} onChange={(e) => setCardQuery(e.target.value)} />
            <ul className="space-y-0.5">
              {cards.data?.map((c) => (
                <li key={c.id}>
                  <button
                    className="w-full truncate rounded px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    onClick={() => {
                      onChange({ cardId: c.id });
                      setCardQuery('');
                    }}
                  >
                    {c.title} <span className="text-xs text-zinc-500">· {c.boardName}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <Button className="w-full" onClick={onAddChild}>
        <Plus className="size-4" /> Adicionar etapa filha
      </Button>
      <p className="text-xs text-zinc-500">Dica: dê duplo clique num nó para criar um filho; arraste da bolinha inferior para ligar nós.</p>
    </aside>
  );
}
