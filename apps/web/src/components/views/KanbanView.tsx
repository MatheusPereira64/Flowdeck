import type { BoardDetail, Card, Column, Label } from '@kanban/core/types';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { CardView } from '../CardItem';
import { ColumnView } from '../ColumnView';
import { Button, inputClass } from '../ui';

type Col = Column & { cards: Card[] };
const stripId = (id: string | number) => String(id).replace(/^(card|col):/, '');

type Props = {
  board: BoardDetail;
  labels: Map<string, Label>;
  cardFilter: ((c: Card) => boolean) | null;
  onOpenCard: (id: string) => void;
  onEditColumn: (c: Column) => void;
  onDraggingChange: (dragging: boolean) => void;
};

export function KanbanView({ board, labels, cardFilter, onOpenCard, onEditColumn, onDraggingChange }: Props) {
  const qc = useQueryClient();
  const [dragging, setDraggingState] = useState<{ type: 'card' | 'column'; id: string } | null>(null);
  const setDragging = (d: typeof dragging) => {
    setDraggingState(d);
    onDraggingChange(!!d);
  };
  const [cols, setCols] = useState<Col[]>(board.columns);
  const colsRef = useRef(cols);
  colsRef.current = cols;
  const dragOrigin = useRef<string | null>(null);
  const [newColumn, setNewColumn] = useState('');

  // Sincroniza com o servidor (polling) quando não está arrastando
  useEffect(() => {
    if (!dragging) setCols(board.columns);
  }, [board.columns, dragging]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['board', board.id] });
  const addCard = useMutation({
    mutationFn: ({ columnId, title }: { columnId: string; title: string }) => api.cards.create(columnId, { title }),
    onSuccess: refresh,
  });
  const addColumn = useMutation({
    mutationFn: (name: string) => api.columns.create(board.id, { name }),
    onSuccess: () => {
      setNewColumn('');
      refresh();
    },
  });
  const renameColumn = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.columns.update(id, { name }),
    onSettled: refresh,
  });
  const persistMove = useMutation({
    mutationFn: async (m: { kind: 'card' | 'column'; id: string; columnId?: string; index: number }) =>
      m.kind === 'card' ? api.cards.move(m.id, m.columnId!, m.index) : api.columns.move(m.id, m.index),
    onSettled: refresh,
  });

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // No toque, segurar ~200ms inicia o arraste (rolar continua funcionando)
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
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
      setCols(board.columns);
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

  const visibleCols = useMemo(
    () => (cardFilter ? cols.map((c) => ({ ...c, cards: c.cards.filter(cardFilter) })) : cols),
    [cols, cardFilter],
  );
  const filtering = !!cardFilter;
  const dragCard = dragging?.type === 'card' ? cols.flatMap((c) => c.cards).find((c) => c.id === dragging.id) : null;
  const dragCol = dragging?.type === 'column' ? cols.find((c) => c.id === dragging.id) : null;

  return (
    <DndContext
      sensors={filtering ? noSensors : sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setDragging(null);
        setCols(board.columns);
      }}
    >
      <div className="scrollbar-thin flex h-full snap-x snap-mandatory items-start gap-3 overflow-x-auto p-3 md:snap-none md:p-4">
        <SortableContext items={visibleCols.map((c) => `col:${c.id}`)} strategy={horizontalListSortingStrategy} disabled={filtering}>
          {visibleCols.map((col) => (
            <ColumnView
              key={col.id}
              column={col}
              labels={labels}
              onOpenCard={(card) => onOpenCard(card.id)}
              onAddCard={(title) => addCard.mutate({ columnId: col.id, title })}
              onEditColumn={() => onEditColumn(col)}
              onRename={(name) => {
                setCols((prev) => prev.map((c) => (c.id === col.id ? { ...c, name } : c)));
                renameColumn.mutate({ id: col.id, name });
              }}
            />
          ))}
        </SortableContext>
        <form
          className="w-[85vw] shrink-0 snap-start sm:w-72"
          onSubmit={(e) => {
            e.preventDefault();
            if (newColumn.trim()) addColumn.mutate(newColumn.trim());
          }}
        >
          <div className="flex gap-1.5 rounded-xl bg-white/50 p-2 backdrop-blur-sm dark:bg-zinc-950/50">
            <input className={inputClass} placeholder="Nova coluna (ex.: Em revisão)" value={newColumn} onChange={(e) => setNewColumn(e.target.value)} />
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
  );
}
