import type { Card, Column, Label } from '@kanban/core/types';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckCircle2, GripVertical, MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';
import { SortableCard } from './CardItem';

type Props = {
  column: Column & { cards: Card[] };
  labels: Map<string, Label>;
  onAddCard: (title: string) => void;
  onOpenCard: (card: Card) => void;
  onEditColumn: () => void;
  onRename: (name: string) => void;
};

export function ColumnView({ column, labels, onAddCard, onOpenCard, onEditColumn, onRename }: Props) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `col:${column.id}`,
    data: { type: 'column' },
  });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(column.name);
  const commitName = () => {
    const n = name.trim();
    setEditingName(false);
    if (n && n !== column.name) onRename(n);
    else setName(column.name);
  };
  const overLimit = column.wipLimit !== null && column.cards.length > column.wipLimit;

  const submit = () => {
    const t = title.trim();
    if (t) onAddCard(t);
    setTitle('');
  };

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex max-h-full w-72 shrink-0 flex-col rounded-xl bg-zinc-100/90 shadow-sm backdrop-blur-sm dark:bg-zinc-950/80 ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex items-center gap-1.5 px-2 pt-2 pb-1">
        <button {...attributes} {...listeners} className="cursor-grab rounded p-0.5 text-zinc-400 hover:text-zinc-600 active:cursor-grabbing" aria-label="Arrastar coluna">
          <GripVertical className="size-4" />
        </button>
        <span className="size-2.5 rounded-full" style={{ background: column.color }} />
        {editingName ? (
          <input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setName(column.name);
                setEditingName(false);
              }
            }}
            className="min-w-0 flex-1 rounded border border-accent-500 bg-white px-1 text-sm font-semibold outline-none dark:bg-zinc-900"
          />
        ) : (
          <button
            className="min-w-0 flex-1 truncate text-left text-sm font-semibold"
            title="Clique para renomear"
            onClick={() => {
              setName(column.name);
              setEditingName(true);
            }}
          >
            {column.name}
          </button>
        )}
        {column.isDone && <CheckCircle2 className="size-3.5 text-emerald-500" aria-label="Coluna de concluídos" />}
        <span className={`rounded px-1.5 text-xs ${overLimit ? 'bg-red-500/15 text-red-500' : 'text-zinc-500'}`}>
          {column.cards.length}
          {column.wipLimit !== null && `/${column.wipLimit}`}
        </span>
        <button onClick={onEditColumn} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800" aria-label="Configurar coluna">
          <MoreHorizontal className="size-4" />
        </button>
      </div>

      <SortableContext items={column.cards.map((c) => `card:${c.id}`)} strategy={verticalListSortingStrategy}>
        <div className="scrollbar-thin flex min-h-8 flex-col gap-2 overflow-y-auto px-2 py-1">
          {column.cards.map((card) => (
            <SortableCard key={card.id} card={card} labels={labels} onOpen={() => onOpenCard(card)} />
          ))}
        </div>
      </SortableContext>

      <div className="p-2">
        {adding ? (
          <div className="space-y-1.5">
            <textarea
              autoFocus
              rows={2}
              value={title}
              placeholder="Título do card"
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === 'Escape') setAdding(false);
              }}
              onBlur={() => {
                submit();
                setAdding(false);
              }}
              className="w-full resize-none rounded-lg border border-accent-500 bg-white p-2 text-sm outline-none dark:bg-zinc-900"
            />
          </div>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            <Plus className="size-4" /> Adicionar card
          </button>
        )}
      </div>
    </div>
  );
}
