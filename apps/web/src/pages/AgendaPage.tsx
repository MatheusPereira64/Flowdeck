import type { CardSearchResult } from '@kanban/core/types';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorBox, PageHeader } from '../components/ui';
import { api } from '../lib/api';
import { DUE_CLASS, dueState, formatDue, PRIORITY_META } from '../lib/format';

const RANGES = [
  { label: '7 dias', days: 7 },
  { label: '30 dias', days: 30 },
  { label: '90 dias', days: 90 },
];

function groupKey(c: CardSearchResult) {
  const s = dueState(c.dueDate!);
  if (s === 'overdue') return 'Atrasados';
  if (s === 'today') return 'Hoje';
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date(c.dueDate!));
}

export function AgendaPage() {
  const [days, setDays] = useState(7);
  const agenda = useQuery({
    queryKey: ['agenda', days],
    queryFn: () => api.cards.search({ dueBefore: new Date(Date.now() + days * 86_400_000).toISOString(), limit: 500 }),
    refetchInterval: 30_000,
  });

  const groups = new Map<string, CardSearchResult[]>();
  for (const c of agenda.data?.filter((c) => c.dueDate) ?? []) {
    const k = groupKey(c);
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Agenda"
        subtitle="Prazos de todos os quadros"
        actions={
          <div className="flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                className={`rounded px-2.5 py-1 text-sm ${days === r.days ? 'bg-zinc-200 font-medium dark:bg-zinc-800' : 'text-zinc-500'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />
      <div className="flex-1 overflow-y-auto p-3 md:p-6">
        {agenda.error && <ErrorBox error={agenda.error} />}
        {agenda.data && groups.size === 0 && <EmptyState>Nenhum prazo nos próximos {days} dias. 🎉</EmptyState>}
        <div className="mx-auto max-w-3xl space-y-6">
          {[...groups].map(([label, cards]) => (
            <section key={label}>
              <h2 className={`mb-2 text-sm font-semibold capitalize ${label === 'Atrasados' ? 'text-red-500' : ''}`}>{label}</h2>
              <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {cards.map((c) => (
                  <li key={c.id}>
                    <Link to={`/boards/${c.boardId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm md:px-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                      <span className="size-2.5 shrink-0 rounded-sm" style={{ background: c.boardColor }} />
                      <span className="min-w-0 flex-1 basis-40 truncate font-medium">{c.title}</span>
                      <span className="hidden text-xs text-zinc-500 sm:inline">
                        {c.boardName} · {c.columnName}
                      </span>
                      {c.priority !== 'none' && (
                        <span className={`rounded px-1.5 py-0.5 text-[11px] ${PRIORITY_META[c.priority].className}`}>
                          {PRIORITY_META[c.priority].label}
                        </span>
                      )}
                      <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${DUE_CLASS[dueState(c.dueDate!)]}`}>
                        <Clock className="size-3" /> {formatDue(c.dueDate!, true)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
