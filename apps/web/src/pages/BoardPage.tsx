import type { BoardDetail, Card, Column, Priority } from '@kanban/core/types';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Plus, Search, Settings2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CardView } from '../components/CardItem';
import { CardModal } from '../components/CardModal';
import { ColumnSettingsModal } from '../components/ColumnSettingsModal';
import { ColumnView } from '../components/ColumnView';
import { Button, ColorPicker, ErrorBox, inputClass, Modal, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { PRIORITY_META } from '../lib/format';

type Col = Column & { cards: Card[] };
const stripId = (id: string | number) => String(id).replace(/^(card|col):/, '');

export function BoardPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [dragging, setDragging] = useState<{ type: 'card' | 'column'; id: string } | null>(null);

  const board = useQuery({
    queryKey: ['board', id],
    queryFn: () => api.boards.get(id),
    // Atualiza periodicamente para refletir mudanças feitas por agentes (pausa durante drag)
    refetchInterval: dragging ? false : 5_000,
  });

  const [cols, setCols] = useState<Col[]>([]);
  const colsRef = useRef(cols);
  colsRef.current = cols;
  const dragOrigin = useRef<string | null>(null);

  useEffect(() => {
    if (board.data && !dragging) setCols(board.data.columns);
  }, [board.data, dragging]);

  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [editingColumn, setEditingColumn] = useState<Column | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [filterPriority, setFilterPriority] = useState<Priority | ''>('');
  const [newColumn, setNewColumn] = useState('');

  const labels = useMemo(() => new Map(board.data?.labels.map((l) => [l.id, l])), [board.data?.labels]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['board', id] });

  const addCard = useMutation({
    mutationFn: ({ columnId, title }: { columnId: string; title: string }) => api.cards.create(columnId, { title }),
    onSuccess: refresh,
  });
  const addColumn = useMutation({
    mutationFn: (name: string) => api.columns.create(id, { name }),
    onSuccess: () => {
      setNewColumn('');
      refresh();
    },
  });
  const persistMove = useMutation({
    mutationFn: async (m: { kind: 'card' | 'column'; id: string; columnId?: string; index: number }) =>
      m.kind === 'card' ? api.cards.move(m.id, m.columnId!, m.index) : api.columns.move(m.id, m.index),
    onSettled: refresh,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const noSensors = useSensors();

  const findColumnOfCard = (cardId: string, list = colsRef.current) => list.find((c) => c.cards.some((k) => k.id === cardId));

  const onDragStart = (e: DragStartEvent) => {
    const type = e.active.data.current?.type as 'card' | 'column';
    const rawId = stripId(e.active.id);
    setDragging({ type, id: rawId });
    dragOrigin.current = type === 'card' ? (findColumnOfCard(rawId)?.id ?? null) : null;
  };

  /** Move o card entre colunas em tempo real (estado local). */
  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over || active.data.current?.type !== 'card') return;
    const cardId = stripId(active.id);
    const overIsColumn = over.data.current?.type === 'column';
    const overId = stripId(over.id);
    setCols((prev) => {
      const from = findColumnOfCard(cardId, prev);
      const to = overIsColumn ? prev.find((c) => c.id === overId) : findColumnOfCard(overId, prev);
      if (!from || !to || from.id === to.id) return prev;
      const card = from.cards.find((c) => c.id === cardId)!;
      const overIndex = overIsColumn ? to.cards.length : to.cards.findIndex((c) => c.id === overId);
      const insertAt = overIndex < 0 ? to.cards.length : overIndex;
      return prev.map((c) => {
        if (c.id === from.id) return { ...c, cards: c.cards.filter((k) => k.id !== cardId) };
        if (c.id === to.id) {
          const cards = [...c.cards];
          cards.splice(insertAt, 0, { ...card, columnId: to.id });
          return { ...c, cards };
        }
        return c;
      });
    });
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    const type = active.data.current?.type;
    const activeId = stripId(active.id);
    setDragging(null);
    if (!over) {
      if (board.data) setCols(board.data.columns);
      return;
    }
    const overId = stripId(over.id);

    if (type === 'column') {
      const oldIndex = cols.findIndex((c) => c.id === activeId);
      const target = over.data.current?.type === 'column' ? overId : findColumnOfCard(overId)?.id;
      const newIndex = cols.findIndex((c) => c.id === target);
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
      setCols(arrayMove(cols, oldIndex, newIndex));
      persistMove.mutate({ kind: 'column', id: activeId, index: newIndex });
      return;
    }

    // Card: reordena dentro da coluna atual (já trocada no dragOver se mudou de coluna)
    const col = findColumnOfCard(activeId);
    if (!col) return;
    const oldIndex = col.cards.findIndex((c) => c.id === activeId);
    const overIndex = over.data.current?.type === 'column' ? col.cards.length - 1 : col.cards.findIndex((c) => c.id === overId);
    const newIndex = overIndex < 0 ? oldIndex : overIndex;
    const reordered = arrayMove(col.cards, oldIndex, newIndex);
    setCols((prev) => prev.map((c) => (c.id === col.id ? { ...c, cards: reordered } : c)));
    if (oldIndex !== newIndex || dragOrigin.current !== col.id) {
      persistMove.mutate({ kind: 'card', id: activeId, columnId: col.id, index: newIndex });
    }
  };

  const visibleCols = useMemo(() => {
    const t = filterText.trim().toLowerCase();
    if (!t && !filterPriority) return cols;
    return cols.map((c) => ({
      ...c,
      cards: c.cards.filter(
        (k) =>
          (!t || k.title.toLowerCase().includes(t) || k.description.toLowerCase().includes(t)) &&
          (!filterPriority || k.priority === filterPriority),
      ),
    }));
  }, [cols, filterText, filterPriority]);
  const filtering = !!filterText.trim() || !!filterPriority;

  if (board.error) return <ErrorBox error={board.error} />;
  if (!board.data) return <div className="p-6 text-sm text-zinc-500">Carregando...</div>;
  const b = board.data;
  const openCard = cols.flatMap((c) => c.cards).find((c) => c.id === openCardId) ?? null;
  const dragCard = dragging?.type === 'card' ? cols.flatMap((c) => c.cards).find((c) => c.id === dragging.id) : null;
  const dragCol = dragging?.type === 'column' ? cols.find((c) => c.id === dragging.id) : null;

  return (
    <div className="flex h-full flex-col">
      <div style={{ borderTop: `3px solid ${b.color}` }} />
      <PageHeader
        title={b.name}
        subtitle={b.description}
        actions={
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2 size-4 text-zinc-400" />
              <input
                className={`${inputClass} w-48 pl-8`}
                placeholder="Filtrar cards"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </div>
            <select
              className={`${inputClass} w-36`}
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value as Priority | '')}
            >
              <option value="">Todas prioridades</option>
              {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
            <Button variant="ghost" onClick={() => setActivityOpen(true)} title="Histórico">
              <History className="size-4" />
            </Button>
            <Button variant="ghost" onClick={() => setSettingsOpen(true)} title="Configurações do quadro">
              <Settings2 className="size-4" />
            </Button>
          </>
        }
      />

      <DndContext
        sensors={filtering ? noSensors : sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setDragging(null);
          setCols(b.columns);
        }}
      >
        <div className="scrollbar-thin flex flex-1 items-start gap-3 overflow-x-auto p-4">
          <SortableContext
            items={visibleCols.map((c) => `col:${c.id}`)}
            strategy={horizontalListSortingStrategy}
            disabled={filtering}
          >
            {visibleCols.map((col) => (
              <ColumnView
                key={col.id}
                column={col}
                labels={labels}
                onOpenCard={(card) => setOpenCardId(card.id)}
                onAddCard={(title) => addCard.mutate({ columnId: col.id, title })}
                onEditColumn={() => setEditingColumn(col)}
              />
            ))}
          </SortableContext>
          <form
            className="w-72 shrink-0"
            onSubmit={(e) => {
              e.preventDefault();
              if (newColumn.trim()) addColumn.mutate(newColumn.trim());
            }}
          >
            <div className="flex gap-1.5 rounded-xl bg-zinc-100/60 p-2 dark:bg-zinc-900/30">
              <input className={inputClass} placeholder="Nova coluna" value={newColumn} onChange={(e) => setNewColumn(e.target.value)} />
              <Button type="submit" aria-label="Adicionar coluna">
                <Plus className="size-4" />
              </Button>
            </div>
          </form>
        </div>
        <DragOverlay>
          {dragCard ? (
            <div className="w-68">
              <CardView card={dragCard} labels={labels} dragging />
            </div>
          ) : dragCol ? (
            <div className="w-72 rounded-xl bg-zinc-100 p-3 text-sm font-semibold opacity-90 shadow-xl dark:bg-zinc-900">
              {dragCol.name} · {dragCol.cards.length} cards
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <CardModal card={openCard} board={{ ...b, columns: cols }} onClose={() => setOpenCardId(null)} />
      <ColumnSettingsModal column={editingColumn} boardId={b.id} onClose={() => setEditingColumn(null)} />
      <BoardSettingsModal open={settingsOpen} board={b} onClose={() => setSettingsOpen(false)} onDeleted={() => navigate('/boards')} />
      <ActivityModal open={activityOpen} boardId={b.id} onClose={() => setActivityOpen(false)} />
    </div>
  );
}

function BoardSettingsModal({ open, board, onClose, onDeleted }: { open: boolean; board: BoardDetail; onClose: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState(board.description);
  const [color, setColor] = useState<string | null>(board.color);
  useEffect(() => {
    if (open) {
      setName(board.name);
      setDescription(board.description);
      setColor(board.color);
    }
  }, [open, board]);
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['boards'] });
    qc.invalidateQueries({ queryKey: ['board', board.id] });
  };
  const save = useMutation({
    mutationFn: () => api.boards.update(board.id, { name: name.trim() || board.name, description, color: color ?? board.color }),
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.boards.remove(board.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['boards'] });
      onDeleted();
    },
  });
  return (
    <Modal open={open} onClose={onClose} title="Configurações do quadro">
      <div className="space-y-4 text-sm">
        <label className="block space-y-1">
          <span className="font-medium">Nome</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Descrição</span>
          <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="space-y-1">
          <span className="font-medium">Cor</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <div className="flex justify-between">
          <Button
            variant="danger"
            onClick={() => confirm(`Excluir o quadro "${board.name}" com todas as colunas e cards?`) && remove.mutate()}
          >
            Excluir quadro
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const ACTION_LABEL: Record<string, string> = {
  'board.created': 'criou o quadro',
  'board.updated': 'editou o quadro',
  'column.created': 'criou uma coluna',
  'column.updated': 'editou uma coluna',
  'column.moved': 'reordenou colunas',
  'column.deleted': 'excluiu uma coluna',
  'card.created': 'criou o card',
  'card.updated': 'editou o card',
  'card.moved': 'moveu o card',
  'card.deleted': 'excluiu o card',
};

function ActivityModal({ open, boardId, onClose }: { open: boolean; boardId: string; onClose: () => void }) {
  const activity = useQuery({ queryKey: ['activity', boardId], queryFn: () => api.boards.activity(boardId), enabled: open });
  return (
    <Modal open={open} onClose={onClose} title="Histórico do quadro">
      <ul className="max-h-[60vh] space-y-2 overflow-y-auto text-sm">
        {activity.data?.map((a) => (
          <li key={a.id} className="flex gap-2">
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                a.actor.startsWith('agent') ? 'bg-violet-500/15 text-violet-500' : 'bg-zinc-500/15 text-zinc-500'
              }`}
            >
              {a.actor === 'user' ? 'você' : a.actor}
            </span>
            <span className="flex-1">
              {ACTION_LABEL[a.action] ?? a.action}
              {typeof a.payload.title === 'string' && <strong> {a.payload.title}</strong>}
              {typeof a.payload.toName === 'string' && <> para {a.payload.toName}</>}
            </span>
            <time className="shrink-0 text-xs text-zinc-500">{new Date(a.createdAt).toLocaleString('pt-BR')}</time>
          </li>
        ))}
        {activity.data?.length === 0 && <li className="text-zinc-500">Sem atividade ainda.</li>}
      </ul>
    </Modal>
  );
}
