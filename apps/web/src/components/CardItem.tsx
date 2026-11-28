import type { Card, Label } from '@kanban/core/types';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckSquare, Clock, TextIcon } from 'lucide-react';
import { DUE_CLASS, dueState, formatDue, PRIORITY_META } from '../lib/format';

export function CardView({ card, labels, dragging }: { card: Card; labels: Map<string, Label>; dragging?: boolean }) {
  const done = card.checklist.filter((i) => i.done).length;
  const due = card.dueDate ? (card.completedAt ? 'later' : dueState(card.dueDate)) : null;
  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-zinc-200 bg-white p-2.5 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900 ${
        dragging ? 'rotate-2 shadow-xl ring-2 ring-accent-500/50' : 'hover:border-zinc-300 dark:hover:border-zinc-700'
      }`}
    >
      {card.color && <div className="absolute inset-y-0 left-0 w-1" style={{ background: card.color }} />}
      {card.labelIds.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {card.labelIds.map((id) => {
            const l = labels.get(id);
            return l ? (
              <span key={id} className="rounded px-1.5 py-0.5 text-[11px] font-medium text-white" style={{ background: l.color }}>
                {l.name}
              </span>
            ) : null;
          })}
        </div>
      )}
      <div className={`font-medium leading-snug ${card.completedAt ? 'text-zinc-400 line-through' : ''}`}>{card.title}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {card.priority !== 'none' && (
          <span className={`rounded px-1.5 py-0.5 font-medium ${PRIORITY_META[card.priority].className}`}>
            {PRIORITY_META[card.priority].label}
          </span>
        )}
        {card.dueDate && due && (
          <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${DUE_CLASS[due]}`}>
            <Clock className="size-3" /> {formatDue(card.dueDate)}
          </span>
        )}
        {card.checklist.length > 0 && (
          <span className={`flex items-center gap-1 ${done === card.checklist.length ? 'text-emerald-500' : 'text-zinc-500'}`}>
            <CheckSquare className="size-3" /> {done}/{card.checklist.length}
          </span>
        )}
        {card.description && <TextIcon className="size-3 text-zinc-400" />}
      </div>
    </div>
  );
}

export function SortableCard({ card, labels, onOpen }: { card: Card; labels: Map<string, Label>; onOpen: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `card:${card.id}`,
    data: { type: 'card', columnId: card.columnId },
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'opacity-30' : ''}
      {...attributes}
      {...listeners}
      onClick={onOpen}
    >
      <CardView card={card} labels={labels} />
    </div>
  );
}
