import type { BoardDetail, Card } from '@kanban/core/types';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api, type CardPatch } from '../../lib/api';
import { addDays, dayKey, diffDays, monthGrid, parseDayKey, startOfDay, WEEKDAYS } from '../../lib/dates';
import { Button } from '../ui';

type Props = {
  board: BoardDetail;
  cardFilter: ((c: Card) => boolean) | null;
  onOpenCard: (id: string) => void;
  onDraggingChange: (dragging: boolean) => void;
};

type Placed = { card: Card; color: string; isStart: boolean; isEnd: boolean };
const MAX_PER_DAY = 4;
const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

/** Período exibido: início→prazo quando há os dois; senão só o dia do prazo (ou do início). */
function cardRange(c: Card): [Date, Date] | null {
  const due = c.dueDate ? new Date(c.dueDate) : null;
  const start = c.startDate ? new Date(c.startDate) : null;
  if (due && start && start <= due) return [startOfDay(start), startOfDay(due)];
  const d = due ?? start;
  return d ? [startOfDay(d), startOfDay(d)] : null;
}

function shift(iso: string | null, days: number): string | null {
  if (!iso) return null;
  return addDays(new Date(iso), days).toISOString();
}

export function CalendarView({ board, cardFilter, onOpenCard, onDraggingChange }: Props) {
  const qc = useQueryClient();
  const today = new Date();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [dragCard, setDragCard] = useState<Card | null>(null);
  // Atualização otimista enquanto a API responde
  const [optimistic, setOptimistic] = useState<Record<string, Partial<Card>>>({});

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: CardPatch }) => api.cards.update(id, patch),
    onSettled: async (_d, _e, v) => {
      await qc.invalidateQueries({ queryKey: ['board', board.id] });
      setOptimistic((o) => {
        const { [v.id]: _, ...rest } = o;
        return rest;
      });
    },
  });

  const colorOf = useMemo(() => new Map(board.columns.map((c) => [c.id, c.color])), [board.columns]);
  const cards = useMemo(() => {
    const all = board.columns.flatMap((c) => c.cards).map((c) => ({ ...c, ...optimistic[c.id] }) as Card);
    return cardFilter ? all.filter(cardFilter) : all;
  }, [board.columns, cardFilter, optimistic]);

  const days = monthGrid(cursor.y, cursor.m);
  const byDay = useMemo(() => {
    const map = new Map<string, Placed[]>();
    const gridStart = days[0]!;
    const gridEnd = days[days.length - 1]!;
    for (const card of cards) {
      const r = cardRange(card);
      if (!r || r[1] < gridStart || r[0] > gridEnd) continue;
      for (let d = r[0] < gridStart ? gridStart : r[0]; d <= r[1] && d <= gridEnd; d = addDays(d, 1)) {
        const k = dayKey(d);
        const list = map.get(k) ?? [];
        list.push({
          card,
          color: card.color ?? colorOf.get(card.columnId) ?? '#64748b',
          isStart: dayKey(d) === dayKey(r[0]),
          isEnd: dayKey(d) === dayKey(r[1]),
        });
        map.set(k, list);
      }
    }
    return map;
  }, [cards, days, colorOf]);
  const undated = cards.filter((c) => !c.dueDate && !c.startDate && !c.completedAt);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const onDragEnd = (e: DragEndEvent) => {
    setDragCard(null);
    onDraggingChange(false);
    const card = e.active.data.current?.card as Card | undefined;
    const fromDay = e.active.data.current?.fromDay as string | undefined;
    const toDay = e.over?.id ? String(e.over.id).replace(/^day:/, '') : null;
    if (!card || !toDay) return;
    let patch: CardPatch;
    if (fromDay) {
      // Move o período inteiro mantendo a duração e o horário
      const delta = diffDays(parseDayKey(fromDay), parseDayKey(toDay));
      if (delta === 0) return;
      patch = { startDate: shift(card.startDate, delta), dueDate: shift(card.dueDate, delta) };
    } else {
      const due = parseDayKey(toDay);
      due.setHours(18, 0, 0, 0);
      patch = { dueDate: due.toISOString() };
    }
    setOptimistic((o) => ({ ...o, [card.id]: patch as Partial<Card> }));
    update.mutate({ id: card.id, patch });
  };

  const nav = (delta: number) =>
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => {
        setDragCard(e.active.data.current?.card ?? null);
        onDraggingChange(true);
      }}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setDragCard(null);
        onDraggingChange(false);
      }}
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        <div className="flex min-h-[28rem] min-w-0 flex-1 flex-col p-2 md:p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => nav(-1)} aria-label="Mês anterior">
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="ghost" onClick={() => nav(1)} aria-label="Próximo mês">
              <ChevronRight className="size-4" />
            </Button>
            <h2 className="text-base font-semibold first-letter:uppercase">{monthFmt.format(new Date(cursor.y, cursor.m, 1))}</h2>
            <Button className="ml-2" onClick={() => setCursor({ y: today.getFullYear(), m: today.getMonth() })}>
              Hoje
            </Button>
            <span className="ml-auto hidden text-xs text-zinc-500 md:inline">Arraste um card para outro dia para reagendar</span>
          </div>
          <div className="grid grid-cols-7 border-b border-zinc-200 text-center text-xs font-medium text-zinc-500 dark:border-zinc-800">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-1.5">
                <span className="hidden sm:inline">{d}</span>
                <span className="sm:hidden">{d[0]}</span>
              </div>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 border-l border-zinc-200 dark:border-zinc-800">
            {days.map((d) => (
              <DayCell
                key={dayKey(d)}
                date={d}
                inMonth={d.getMonth() === cursor.m}
                isToday={dayKey(d) === dayKey(today)}
                items={byDay.get(dayKey(d)) ?? []}
                onOpenCard={onOpenCard}
              />
            ))}
          </div>
        </div>

        <aside className="max-h-44 shrink-0 overflow-y-auto border-t border-zinc-200 p-3 lg:max-h-none lg:w-60 lg:border-t-0 lg:border-l dark:border-zinc-800">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <CalendarX2 className="size-4" /> Sem data <span className="font-normal text-zinc-500">{undated.length}</span>
          </h3>
          <p className="mb-2 text-xs text-zinc-500">Arraste para um dia para definir o prazo.</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
            {undated.map((c) => (
              <DraggableChip key={c.id} id={`undated:${c.id}`} card={c} color={c.color ?? colorOf.get(c.columnId) ?? '#64748b'} onOpen={() => onOpenCard(c.id)} block />
            ))}
          </div>
        </aside>
      </div>
      <DragOverlay>
        {dragCard && (
          <div className="rounded bg-accent-500 px-2 py-1 text-xs font-medium text-white shadow-lg">{dragCard.title}</div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function DayCell({ date, inMonth, isToday, items, onOpenCard }: { date: Date; inMonth: boolean; isToday: boolean; items: Placed[]; onOpenCard: (id: string) => void }) {
  const key = dayKey(date);
  const { setNodeRef, isOver } = useDroppable({ id: `day:${key}` });
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, MAX_PER_DAY);
  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-14 flex-col gap-0.5 overflow-hidden border-r border-b border-zinc-200 p-0.5 sm:p-1 dark:border-zinc-800 ${
        inMonth ? '' : 'bg-zinc-100/50 dark:bg-zinc-900/40'
      } ${isOver ? 'bg-accent-500/10 ring-2 ring-accent-500 ring-inset' : ''}`}
    >
      <span
        className={`mb-0.5 self-end rounded-full px-1.5 text-xs ${
          isToday ? 'bg-accent-500 font-semibold text-white' : inMonth ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-400'
        }`}
      >
        {date.getDate()}
      </span>
      <div className="scrollbar-thin flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {visible.map((p) => (
          <DraggableChip
            key={p.card.id}
            id={`${key}:${p.card.id}`}
            card={p.card}
            color={p.color}
            fromDay={key}
            showTitle={p.isStart || date.getDay() === 0}
            roundLeft={p.isStart}
            roundRight={p.isEnd}
            onOpen={() => onOpenCard(p.card.id)}
          />
        ))}
        {items.length > MAX_PER_DAY && (
          <button onClick={() => setExpanded((v) => !v)} className="px-1 text-left text-[11px] text-zinc-500 hover:underline">
            {expanded ? 'mostrar menos' : `+${items.length - MAX_PER_DAY} mais`}
          </button>
        )}
      </div>
    </div>
  );
}

function DraggableChip({
  id,
  card,
  color,
  fromDay,
  showTitle = true,
  roundLeft = true,
  roundRight = true,
  block,
  onOpen,
}: {
  id: string;
  card: Card;
  color: string;
  fromDay?: string;
  showTitle?: boolean;
  roundLeft?: boolean;
  roundRight?: boolean;
  block?: boolean;
  onOpen: () => void;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id, data: { card, fromDay } });
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      title={card.title}
      className={`truncate px-1 py-0.5 text-left text-[10px] font-medium text-white sm:px-1.5 sm:text-[11px] ${block ? 'w-full rounded-md py-1.5 text-xs' : ''} ${
        roundLeft ? 'rounded-l' : '-ml-1 pl-2.5'
      } ${roundRight ? 'rounded-r' : '-mr-1'} ${card.completedAt ? 'line-through opacity-60' : ''} ${isDragging ? 'opacity-30' : ''}`}
      style={{ background: color }}
    >
      {showTitle ? card.title : ' '}
    </button>
  );
}
