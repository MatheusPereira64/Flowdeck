import type { BoardDetail, Card } from '@kanban/core/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarX2, CheckCircle2, Lock } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { api, type CardPatch } from '../../lib/api';
import { addDays, diffDays, startOfDay } from '../../lib/dates';
import { useMediaQuery } from '../../lib/useMediaQuery';

type Props = {
  board: BoardDetail;
  cardFilter: ((c: Card) => boolean) | null;
  onOpenCard: (id: string) => void;
  onDraggingChange: (dragging: boolean) => void;
};

const ZOOMS = { day: { px: 44, label: 'Dias' }, week: { px: 18, label: 'Semanas' }, month: { px: 6, label: 'Meses' } } as const;
type Zoom = keyof typeof ZOOMS;
const ROW = 36;
const HEADER = 48;
const ZOOM_KEY = 'flowdeck:timeline-zoom';

const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

type DragMode = 'move' | 'start' | 'end';
type Drag = { id: string; mode: DragMode; x0: number; delta: number; moved: boolean };
type Row = { kind: 'group'; key: string; name: string; color: string; count: number } | { kind: 'card'; key: string; card: Card; s: Date; e: Date; color: string; done: boolean };

const shiftIso = (iso: string, days: number) => addDays(new Date(iso), days).toISOString();

/** Período do card: início→prazo; com só uma das datas, vira um marco de um dia. */
function span(c: Card): [Date, Date] | null {
  const s = c.startDate ? startOfDay(new Date(c.startDate)) : null;
  const e = c.dueDate ? startOfDay(new Date(c.dueDate)) : null;
  if (s && e) return s <= e ? [s, e] : [e, s];
  const d = s ?? e;
  return d ? [d, d] : null;
}

/** Novas datas após arrastar `delta` dias. Mantém o horário original de cada data. */
function applyDrag(c: Card, mode: DragMode, delta: number): CardPatch {
  if (!delta) return {};
  const start = c.startDate;
  const due = c.dueDate;
  if (mode === 'move') return { ...(start ? { startDate: shiftIso(start, delta) } : {}), ...(due ? { dueDate: shiftIso(due, delta) } : {}) };
  if (mode === 'end') {
    if (due) {
      const next = shiftIso(due, delta);
      return start && startOfDay(new Date(next)) < startOfDay(new Date(start)) ? { dueDate: start } : { dueDate: next };
    }
    // só tinha início: arrastar o fim cria o prazo
    return delta > 0 ? { dueDate: new Date(startOfDay(addDays(new Date(start!), delta)).getTime() + 18 * 3_600_000).toISOString() } : {};
  }
  if (start) {
    const next = shiftIso(start, delta);
    return due && startOfDay(new Date(next)) > startOfDay(new Date(due)) ? { startDate: due } : { startDate: next };
  }
  // só tinha prazo: arrastar o início para trás cria a data de início
  return delta < 0 ? { startDate: startOfDay(addDays(new Date(due!), delta)).toISOString() } : {};
}

export function TimelineView({ board, cardFilter, onOpenCard, onDraggingChange }: Props) {
  const qc = useQueryClient();
  const mobile = useMediaQuery('(max-width: 639px)');
  const LEFT = mobile ? 136 : 260;
  const [zoom, setZoomState] = useState<Zoom>(() => {
    try {
      const z = localStorage.getItem(ZOOM_KEY);
      return z && z in ZOOMS ? (z as Zoom) : 'day';
    } catch {
      return 'day';
    }
  });
  const setZoom = (z: Zoom) => {
    setZoomState(z);
    try {
      localStorage.setItem(ZOOM_KEY, z);
    } catch {
      /* ignora */
    }
  };
  const dw = ZOOMS[zoom].px;
  const [optimistic, setOptimistic] = useState<Record<string, CardPatch>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: CardPatch }) => api.cards.update(id, patch),
    onSettled: async (_d, _e, v) => {
      await qc.invalidateQueries({ queryKey: ['board', board.id] });
      setOptimistic(({ [v.id]: _, ...rest }) => rest);
    },
  });

  const cards = useMemo(() => {
    const all = board.columns.flatMap((c) => c.cards).map((c) => ({ ...c, ...optimistic[c.id] }) as Card);
    return cardFilter ? all.filter(cardFilter) : all;
  }, [board.columns, cardFilter, optimistic]);

  const today = startOfDay(new Date());
  const dated = cards.filter((c) => span(c));
  const undated = cards.filter((c) => !span(c));

  // Janela de datas: um pouco antes do primeiro card (ou de hoje) até depois do último
  const [rangeStart, totalDays] = useMemo(() => {
    let min = today;
    let max = addDays(today, 30);
    for (const c of dated) {
      const [s, e] = span(c)!;
      if (s < min) min = s;
      if (e > max) max = e;
    }
    const start = addDays(min, -(zoom === 'month' ? 30 : 7));
    const end = addDays(max, zoom === 'month' ? 60 : 21);
    return [start, diffDays(start, end) + 1];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dated.length, zoom, board.id, today.getTime()]);
  const totalW = totalDays * dw;
  const xOf = (d: Date) => diffDays(rangeStart, d) * dw;

  const colById = useMemo(() => new Map(board.columns.map((c) => [c.id, c])), [board.columns]);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const col of board.columns) {
      const list = dated
        .filter((c) => c.columnId === col.id)
        .map((c) => ({ c, r: span(c)! }))
        .sort((a, b) => a.r[0].getTime() - b.r[0].getTime() || a.r[1].getTime() - b.r[1].getTime());
      if (!list.length) continue;
      out.push({ kind: 'group', key: `g-${col.id}`, name: col.name, color: col.color, count: list.length });
      for (const { c, r } of list) out.push({ kind: 'card', key: c.id, card: c, s: r[0], e: r[1], color: c.color ?? col.color, done: !!c.completedAt || col.isDone });
    }
    return out;
  }, [board.columns, dated]);

  // Posição de cada card (para as setas de dependência), já com o arraste em andamento
  const geom = useMemo(() => {
    const m = new Map<string, { x1: number; x2: number; y: number; done: boolean }>();
    rows.forEach((r, i) => {
      if (r.kind !== 'card') return;
      let s = r.s;
      let e = r.e;
      if (drag?.id === r.card.id && drag.delta) {
        if (drag.mode !== 'end') s = addDays(s, drag.delta);
        if (drag.mode !== 'start') e = addDays(e, drag.delta);
        if (drag.mode === 'start' && s > e) s = e;
        if (drag.mode === 'end' && e < s) e = s;
      }
      m.set(r.card.id, { x1: xOf(s), x2: xOf(e) + dw, y: i * ROW + ROW / 2, done: r.done });
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, drag, dw, rangeStart]);

  const arrows = board.dependencies
    .map((d) => ({ from: geom.get(d.blockedById), to: geom.get(d.cardId), key: `${d.blockedById}-${d.cardId}` }))
    .filter((a): a is { from: NonNullable<typeof a.from>; to: NonNullable<typeof a.to>; key: string } => !!a.from && !!a.to);

  // Começa mostrando a semana atual
  const scrolledFor = useRef<string>('');
  useLayoutEffect(() => {
    const el = scroller.current;
    const k = `${board.id}-${zoom}`;
    if (!el || scrolledFor.current === k) return;
    scrolledFor.current = k;
    el.scrollLeft = Math.max(0, xOf(today) - dw * (zoom === 'day' ? 3 : zoom === 'week' ? 10 : 30));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id, zoom, rangeStart]);

  const scrollToToday = () => scroller.current?.scrollTo({ left: Math.max(0, xOf(today) - (scroller.current.clientWidth - LEFT) / 2), behavior: 'smooth' });

  // Arraste com ponteiro (mouse, toque e caneta)
  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      setDrag((d) => (d ? { ...d, delta: Math.round((e.clientX - d.x0) / dw), moved: d.moved || Math.abs(e.clientX - d.x0) > 4 } : d));
    };
    const onUp = () => {
      setDrag((d) => {
        if (!d) return null;
        const card = cards.find((c) => c.id === d.id);
        if (card && !d.moved) onOpenCard(card.id);
        else if (card && d.delta) {
          const patch = applyDrag(card, d.mode, d.delta);
          if (Object.keys(patch).length) {
            setOptimistic((o) => ({ ...o, [card.id]: patch }));
            update.mutate({ id: card.id, patch });
          }
        }
        return null;
      });
      onDraggingChange(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    window.addEventListener('pointercancel', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id, drag?.mode, dw]);

  const startDrag = (e: RPointerEvent, id: string, mode: DragMode) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onDraggingChange(true);
    setDrag({ id, mode, x0: e.clientX, delta: 0, moved: false });
  };

  // Cabeçalho: meses em cima, dias (ou semanas) embaixo
  const months = useMemo(() => {
    const list: { label: string; x: number; w: number }[] = [];
    let d = rangeStart;
    while (diffDays(rangeStart, d) < totalDays) {
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      const from = diffDays(rangeStart, d);
      const to = Math.min(diffDays(rangeStart, next), totalDays);
      const raw = zoom === 'month' ? monthShort.format(d).replace('.', '') : monthFmt.format(d);
      list.push({ label: raw.charAt(0).toUpperCase() + raw.slice(1), x: from * dw, w: (to - from) * dw });
      d = next;
    }
    return list;
  }, [rangeStart, totalDays, dw, zoom]);
  const ticks = useMemo(() => {
    const list: { x: number; label: string; weekend: boolean; isToday: boolean }[] = [];
    for (let i = 0; i < totalDays; i++) {
      const d = addDays(rangeStart, i);
      const show = zoom === 'day' || (zoom === 'week' && d.getDay() === 1) || (zoom === 'month' && d.getDate() === 1);
      list.push({ x: i * dw, label: show ? String(d.getDate()) : '', weekend: d.getDay() === 0 || d.getDay() === 6, isToday: diffDays(d, today) === 0 });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeStart, totalDays, dw, zoom]);

  const bodyH = rows.length * ROW;
  const todayX = xOf(today);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 md:px-6 dark:border-zinc-800">
        <div className="flex rounded-lg bg-zinc-100 p-0.5 text-sm dark:bg-zinc-800" role="group" aria-label="Escala">
          {(Object.keys(ZOOMS) as Zoom[]).map((z) => (
            <button key={z} onClick={() => setZoom(z)} className={`rounded-md px-2.5 py-1 ${zoom === z ? 'bg-white shadow-sm dark:bg-zinc-900' : 'text-zinc-500'}`}>
              {ZOOMS[z].label}
            </button>
          ))}
        </div>
        <button onClick={scrollToToday} className="rounded-md border border-zinc-300 px-2.5 py-1 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          Hoje
        </button>
        <span className="ml-auto hidden text-xs text-zinc-500 md:inline">Arraste a barra para mudar as datas · puxe as pontas para início e prazo · clique para abrir</span>
      </div>

      {rows.length === 0 ? (
        <div className="grid flex-1 place-items-center p-6 text-center text-sm text-zinc-500">
          <div>
            <CalendarX2 className="mx-auto mb-2 size-8" />
            Nenhum card com início ou prazo{cardFilter ? ' (com os filtros atuais)' : ''}. Defina datas nos cards para vê-los na linha do tempo.
          </div>
        </div>
      ) : (
        <div ref={scroller} className="scrollbar-thin relative min-h-0 flex-1 overflow-auto select-none" style={{ touchAction: drag ? 'none' : undefined }}>
          <div style={{ width: LEFT + totalW, minHeight: '100%' }} className="relative">
            {/* Cabeçalho */}
            <div className="sticky top-0 z-30 flex border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950" style={{ height: HEADER }}>
              <div className="sticky left-0 z-10 flex shrink-0 items-end border-r border-zinc-200 bg-white px-3 pb-1.5 text-xs font-semibold text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950" style={{ width: LEFT }}>
                Card
              </div>
              <div className="relative shrink-0" style={{ width: totalW }}>
                {months.map((m) => (
                  <div key={m.x} className="absolute top-0 truncate border-l border-zinc-200 px-1.5 pt-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:text-zinc-300" style={{ left: m.x, width: m.w }}>
                    {m.label}
                  </div>
                ))}
                {ticks.map(
                  (t) =>
                    t.label && (
                      <div
                        key={t.x}
                        className={`absolute bottom-1 text-center text-[11px] tabular-nums ${t.isToday ? 'font-bold text-accent-500' : t.weekend && zoom === 'day' ? 'text-zinc-400' : 'text-zinc-500'}`}
                        style={{ left: t.x, width: zoom === 'day' ? dw : undefined }}
                      >
                        {t.label}
                      </div>
                    ),
                )}
              </div>
            </div>

            {/* Linhas */}
            <div className="relative" style={{ height: bodyH }}>
              {/* Fundo: fins de semana e hoje */}
              <div className="pointer-events-none absolute top-0 bottom-0" style={{ left: LEFT, width: totalW }}>
                {zoom === 'day' &&
                  ticks.map((t) => t.weekend && <div key={t.x} className="absolute top-0 bottom-0 bg-zinc-100/70 dark:bg-zinc-900/60" style={{ left: t.x, width: dw }} />)}
                {zoom === 'week' && ticks.map((t) => t.label && <div key={t.x} className="absolute top-0 bottom-0 border-l border-zinc-100 dark:border-zinc-900" style={{ left: t.x }} />)}
                <div className="absolute top-0 bottom-0 w-0.5 bg-accent-500/70" style={{ left: todayX + dw / 2 - 1 }} title="Hoje" />
              </div>

              {rows.map((r, i) =>
                r.kind === 'group' ? (
                  <div key={r.key} className="absolute right-0 left-0 flex items-center border-b border-zinc-100 dark:border-zinc-900" style={{ top: i * ROW, height: ROW }}>
                    <div className="sticky left-0 flex h-full items-center gap-2 bg-zinc-50 px-3 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:bg-zinc-900" style={{ width: LEFT }}>
                      <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />
                      <span className="truncate">{r.name}</span>
                      <span className="font-normal">{r.count}</span>
                    </div>
                  </div>
                ) : (
                  <TimelineRow
                    key={r.key}
                    row={r}
                    top={i * ROW}
                    left={LEFT}
                    geom={geom.get(r.card.id)!}
                    dragging={drag?.id === r.card.id}
                    blocked={!!(r.card as Card & { blockedBy?: number }).blockedBy && !r.done}
                    onOpen={() => onOpenCard(r.card.id)}
                    onDrag={(e, mode) => startDrag(e, r.card.id, mode)}
                    columnName={colById.get(r.card.columnId)?.name ?? ''}
                  />
                ),
              )}

              {/* Setas de dependência: do fim do bloqueador ao início do card bloqueado */}
              <svg className="pointer-events-none absolute top-0 overflow-visible" style={{ left: LEFT, width: totalW, height: bodyH }} aria-hidden>
                <defs>
                  <marker id="tl-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                    <path d="M0,0 L8,4 L0,8 z" fill="context-stroke" />
                  </marker>
                </defs>
                {arrows.map(({ from, to, key }) => {
                  const conflict = !from.done && to.x1 < from.x2;
                  const midX = Math.max(from.x2 + 8, Math.min(to.x1 - 8, from.x2 + 16));
                  const d = to.x1 - 6 > from.x2 + 6 ? `M${from.x2},${from.y} H${midX} V${to.y} H${to.x1 - 2}` : `M${from.x2},${from.y} h8 V${(from.y + to.y) / 2} H${to.x1 - 10} V${to.y} H${to.x1 - 2}`;
                  return <path key={key} d={d} fill="none" strokeWidth={1.5} className={conflict ? 'stroke-red-500' : 'stroke-zinc-400 dark:stroke-zinc-500'} markerEnd="url(#tl-arrow)" />;
                })}
              </svg>
            </div>
          </div>
        </div>
      )}

      {undated.length > 0 && (
        <div className="scrollbar-thin flex max-h-28 shrink-0 flex-wrap items-center gap-1.5 overflow-y-auto border-t border-zinc-200 px-3 py-2 md:px-6 dark:border-zinc-800">
          <span className="mr-1 text-xs text-zinc-500">Sem datas ({undated.length}):</span>
          {undated.map((c) => (
            <button key={c.id} onClick={() => onOpenCard(c.id)} className="max-w-48 truncate rounded-md bg-zinc-100 px-2 py-0.5 text-xs hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700">
              {c.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TimelineRow({
  row,
  top,
  left,
  geom,
  dragging,
  blocked,
  onOpen,
  onDrag,
  columnName,
}: {
  row: Extract<Row, { kind: 'card' }>;
  top: number;
  left: number;
  geom: { x1: number; x2: number };
  dragging: boolean;
  blocked: boolean;
  onOpen: () => void;
  onDrag: (e: RPointerEvent, mode: DragMode) => void;
  columnName: string;
}) {
  const { card, done, color } = row;
  const w = geom.x2 - geom.x1;
  const label = `${card.title} — ${card.startDate ? `${dayFmt.format(new Date(card.startDate))} → ` : ''}${card.dueDate ? dayFmt.format(new Date(card.dueDate)) : ''}`;
  return (
    <div className="group absolute right-0 left-0 border-b border-zinc-100 dark:border-zinc-900" style={{ top, height: ROW }}>
      <button
        onClick={onOpen}
        className="sticky left-0 z-10 flex h-full items-center gap-1.5 border-r border-zinc-200 bg-white px-3 text-left text-sm hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900"
        style={{ width: left }}
        title={`${card.title} · ${columnName}`}
      >
        {done ? <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" /> : blocked ? <Lock className="size-3.5 shrink-0 text-red-500" /> : null}
        <span className={`truncate ${done ? 'text-zinc-400 line-through' : ''}`}>{card.title}</span>
      </button>
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        title={label}
        onKeyDown={(e) => e.key === 'Enter' && onOpen()}
        onPointerDown={(e) => onDrag(e, 'move')}
        className={`absolute top-1.5 flex h-6 cursor-grab items-center overflow-visible rounded-md text-xs font-medium text-white shadow-sm active:cursor-grabbing ${
          dragging ? 'ring-2 ring-accent-500 ring-offset-1 ring-offset-white dark:ring-offset-zinc-950' : ''
        } ${done ? 'opacity-55' : ''} ${blocked ? 'outline-2 outline-red-500 outline-dashed' : ''}`}
        style={{ left: left + geom.x1 + 1, width: Math.max(w - 2, 6), background: color, touchAction: 'none' }}
      >
        {/* Alças para mudar início e prazo */}
        <span onPointerDown={(e) => onDrag(e, 'start')} className="absolute top-0 bottom-0 -left-1 w-2.5 cursor-ew-resize rounded-l-md group-hover:bg-black/20" aria-hidden />
        <span className={`pointer-events-none truncate px-2 ${w < 60 ? 'absolute left-full pl-1.5 text-zinc-700 dark:text-zinc-200' : ''}`} style={{ textShadow: w < 60 ? undefined : '0 1px 1px rgb(0 0 0 / 0.25)' }}>
          {card.title}
        </span>
        <span onPointerDown={(e) => onDrag(e, 'end')} className="absolute top-0 -right-1 bottom-0 w-2.5 cursor-ew-resize rounded-r-md group-hover:bg-black/20" aria-hidden />
      </div>
    </div>
  );
}
