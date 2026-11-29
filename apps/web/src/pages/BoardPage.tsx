import type { Card, Column, Priority } from '@kanban/core/types';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChartGantt, History, KanbanSquare, List, Search, Settings2, Zap } from 'lucide-react';
import { AutomationsModal } from '../components/AutomationsModal';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActivityModal, BoardSettingsModal } from '../components/BoardModals';
import { CardModal } from '../components/CardModal';
import { setRealtimePaused, useRealtime } from '../lib/realtime';
import { TimelineView } from '../components/views/TimelineView';
import { ColumnSettingsModal } from '../components/ColumnSettingsModal';
import { Button, ErrorBox, inputClass, PageHeader } from '../components/ui';
import { CalendarView } from '../components/views/CalendarView';
import { KanbanView } from '../components/views/KanbanView';
import { ListView } from '../components/views/ListView';
import { api } from '../lib/api';
import { backgroundCss } from '../lib/backgrounds';
import { PRIORITY_META } from '../lib/format';

const VIEWS = [
  { id: 'board', label: 'Quadro', icon: KanbanSquare },
  { id: 'list', label: 'Lista', icon: List },
  { id: 'calendar', label: 'Calendário', icon: CalendarDays },
  { id: 'timeline', label: 'Linha do tempo', icon: ChartGantt },
] as const;
type ViewId = (typeof VIEWS)[number]['id'];

export function BoardPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view: ViewId = VIEWS.some((v) => v.id === params.get('view')) ? (params.get('view') as ViewId) : 'board';
  const [dragging, setDragging] = useState(false);
  const realtime = useRealtime();

  const board = useQuery({
    queryKey: ['board', id],
    queryFn: () => api.boards.get(id),
    // Mudanças de agentes chegam pelo tempo real (SSE); o polling é só um plano B
    refetchInterval: dragging ? false : realtime ? 60_000 : 5_000,
  });

  const [openCardId, setOpenCardIdState] = useState<string | null>(params.get('card'));
  // Links para outros cards (bloqueios, subtarefas) mudam só o ?card=
  const cardParam = params.get('card');
  useEffect(() => setOpenCardIdState(cardParam), [cardParam]);
  // Card aberto fica na URL (?card=) — links compartilháveis
  const setOpenCardId = useCallback(
    (cardId: string | null) => {
      setOpenCardIdState(cardId);
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (cardId) next.set('card', cardId);
          else next.delete('card');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const [editingColumn, setEditingColumn] = useState<Column | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [filterPriority, setFilterPriority] = useState<Priority | ''>('');

  const labels = useMemo(() => new Map(board.data?.labels.map((l) => [l.id, l])), [board.data?.labels]);
  const cardFilter = useMemo(() => {
    const t = filterText.trim().toLowerCase();
    if (!t && !filterPriority) return null;
    return (k: Card) =>
      (!t || k.title.toLowerCase().includes(t) || k.description.toLowerCase().includes(t)) && (!filterPriority || k.priority === filterPriority);
  }, [filterText, filterPriority]);
  const onDraggingChange = useCallback((d: boolean) => {
    setDragging(d);
    setRealtimePaused(d);
  }, []);

  if (board.error) return <ErrorBox error={board.error} />;
  if (!board.data) return <div className="p-6 text-sm text-zinc-500">Carregando...</div>;
  const b = board.data;
  const openCard = b.columns.flatMap((c) => c.cards).find((c) => c.id === openCardId) ?? null;

  return (
    <div className="flex h-full flex-col">
      <div style={{ borderTop: `3px solid ${b.color}` }} />
      <PageHeader
        title={b.name}
        subtitle={b.description}
        actions={
          <>
            <div className="relative min-w-0 flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-2 left-2 size-4 text-zinc-400" />
              <input className={`${inputClass} pl-8 sm:w-48`} placeholder="Filtrar cards" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
            </div>
            <select className={`${inputClass.replace('w-full ', '')} w-36 sm:w-40`} value={filterPriority} onChange={(e) => setFilterPriority(e.target.value as Priority | '')}>
              <option value="">Todas prioridades</option>
              {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
            <Button variant="ghost" onClick={() => setAutomationsOpen(true)} title="Automações">
              <Zap className="size-4" />
            </Button>
            <Button variant="ghost" onClick={() => setActivityOpen(true)} title="Histórico">
              <History className="size-4" />
            </Button>
            <Button variant="ghost" onClick={() => setSettingsOpen(true)} title="Configurações do quadro">
              <Settings2 className="size-4" />
            </Button>
          </>
        }
      />

      <nav className="scrollbar-thin flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 px-3 md:px-6 dark:border-zinc-800" role="tablist">
        {VIEWS.map(({ id: vid, label, icon: Icon }) => (
          <button
            key={vid}
            role="tab"
            aria-selected={view === vid}
            onClick={() => setParams(vid === 'board' ? {} : { view: vid }, { replace: true })}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors ${
              view === vid ? 'border-accent-500 font-medium text-zinc-900 dark:text-zinc-50' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </nav>

      <div
        className={`min-h-0 flex-1 ${backgroundCss(b.background) ? '' : 'board-bg'}`}
        style={{ ['--board-color' as string]: b.color, background: backgroundCss(b.background) ?? undefined }}
      >
        {view === 'board' && (
          <KanbanView
            board={b}
            labels={labels}
            cardFilter={cardFilter}
            onOpenCard={setOpenCardId}
            onEditColumn={setEditingColumn}
            onDraggingChange={onDraggingChange}
          />
        )}
        {view === 'list' && <ListView board={b} labels={labels} cardFilter={cardFilter} onOpenCard={setOpenCardId} />}
        {view === 'calendar' && <CalendarView board={b} cardFilter={cardFilter} onOpenCard={setOpenCardId} onDraggingChange={onDraggingChange} />}
        {view === 'timeline' && <TimelineView board={b} cardFilter={cardFilter} onOpenCard={setOpenCardId} onDraggingChange={onDraggingChange} />}
      </div>

      <CardModal card={openCard} board={b} onClose={() => setOpenCardId(null)} />
      <ColumnSettingsModal column={editingColumn} boardId={b.id} onClose={() => setEditingColumn(null)} />
      <BoardSettingsModal open={settingsOpen} board={b} onClose={() => setSettingsOpen(false)} onDeleted={() => navigate('/boards')} />
      <ActivityModal open={activityOpen} boardId={b.id} onClose={() => setActivityOpen(false)} />
      <AutomationsModal open={automationsOpen} board={b} onClose={() => setAutomationsOpen(false)} />
    </div>
  );
}
