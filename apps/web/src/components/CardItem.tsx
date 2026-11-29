import type { Card, Label } from '@kanban/core/types';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckCircle2, CheckSquare, Clock, CornerLeftUp, Lock, MessageSquare, Paperclip, Repeat, TextIcon } from 'lucide-react';
import { attachmentUrl } from '../lib/api';
import { DUE_CLASS, dueState, formatDue, PRIORITY_META } from '../lib/format';

type CardWithCounts = Card & { attachmentCount?: number; commentCount?: number; blockedBy?: number };

export function CardView({ card, labels, dragging }: { card: CardWithCounts; labels: Map<string, Label>; dragging?: boolean }) {
  const done = card.checklist.filter((i) => i.done).length;
  const due = card.dueDate ? (card.completedAt ? 'later' : dueState(card.dueDate)) : null;
  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900 ${
        dragging ? 'rotate-2 shadow-xl ring-2 ring-accent-500/50' : 'hover:ring-2 hover:ring-accent-500/40'
      }`}
    >
      {card.coverAttachmentId ? (
        <div className="h-32 w-full bg-zinc-100 dark:bg-zinc-800" style={card.color ? { background: card.color } : undefined}>
          <img src={attachmentUrl(card.coverAttachmentId)} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
        </div>
      ) : (
        card.color && <div className="h-8 w-full" style={{ background: card.color }} />
      )}
      <div className="p-2.5">
      {card.labelIds.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {card.labelIds.map((id) => {
            const l = labels.get(id);
            return l ? (
              <span key={id} className="rounded-sm px-2 py-0.5 text-[11px] leading-4 font-semibold text-white" style={{ background: l.color }}>
                {l.name}
              </span>
            ) : null;
          })}
        </div>
      )}
      <div className={`flex items-start gap-1.5 leading-snug font-medium ${card.completedAt ? 'text-zinc-400' : ''}`}>
        {card.completedAt && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-label="Concluído" />}
        <span>{card.title}</span>
      </div>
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
        {!!card.blockedBy && !card.completedAt && (
          <span className="flex items-center gap-0.5 rounded bg-red-500/15 px-1.5 py-0.5 text-red-500" title={`Bloqueado por ${card.blockedBy} card(s)`}>
            <Lock className="size-3" /> {card.blockedBy}
          </span>
        )}
        {card.parentCardId && <CornerLeftUp className="size-3 text-zinc-400" aria-label="Subtarefa" />}
        {card.recurrence && <Repeat className="size-3 text-accent-500" aria-label="Card recorrente" />}
        {card.description && <TextIcon className="size-3 text-zinc-400" />}
        {!!card.commentCount && (
          <span className="flex items-center gap-0.5 text-zinc-500" title={`${card.commentCount} comentário(s)`}>
            <MessageSquare className="size-3" /> {card.commentCount}
          </span>
        )}
        {!!card.attachmentCount && (
          <span className="flex items-center gap-0.5 text-zinc-500" title={`${card.attachmentCount} anexo(s)`}>
            <Paperclip className="size-3" /> {card.attachmentCount}
          </span>
        )}
      </div>
      </div>
    </div>
  );
}

export function SortableCard({ card, labels, onOpen }: { card: CardWithCounts; labels: Map<string, Label>; onOpen: () => void }) {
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
