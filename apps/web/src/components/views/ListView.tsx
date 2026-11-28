import type { BoardDetail, Card, Label, Priority } from '@kanban/core/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api, type CardPatch } from '../../lib/api';
import { DUE_CLASS, dueState, formatDue, PRIORITY_META, toLocalInput } from '../../lib/format';

type SortKey = 'position' | 'dueDate' | 'priority' | 'title';
const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

const sorters: Record<SortKey, (a: Card, b: Card) => number> = {
  position: (a, b) => a.position - b.position,
  title: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
  priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
  dueDate: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
};

type Props = {
  board: BoardDetail;
  labels: Map<string, Label>;
  cardFilter: ((c: Card) => boolean) | null;
  onOpenCard: (id: string) => void;
};

const cellSelect =
  'w-full cursor-pointer rounded border border-transparent bg-transparent px-1 py-0.5 text-xs outline-none hover:border-zinc-300 focus:border-accent-500 dark:hover:border-zinc-700';

export function ListView({ board, labels, cardFilter, onOpenCard }: Props) {
  const qc = useQueryClient();
  const [sort, setSort] = useState<SortKey>('position');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');

  const refresh = () => qc.invalidateQueries({ queryKey: ['board', board.id] });
  const update = useMutation({ mutationFn: ({ id, patch }: { id: string; patch: CardPatch }) => api.cards.update(id, patch), onSettled: refresh });
  const move = useMutation({ mutationFn: ({ id, columnId }: { id: string; columnId: string }) => api.cards.move(id, columnId, 0), onSettled: refresh });
  const create = useMutation({
    mutationFn: ({ columnId, title }: { columnId: string; title: string }) => api.cards.create(columnId, { title }),
    onSuccess: () => {
      setNewTitle('');
      refresh();
    },
  });

  const groups = useMemo(
    () =>
      board.columns.map((col) => ({
        col,
        cards: (cardFilter ? col.cards.filter(cardFilter) : col.cards).slice().sort(sorters[sort]),
      })),
    [board.columns, cardFilter, sort],
  );

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="h-full overflow-auto p-3 md:p-4">
      <div className="mb-3 flex items-center justify-end gap-2 text-sm">
        <span className="text-zinc-500">Ordenar por</span>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700">
          <option value="position">Ordem do quadro</option>
          <option value="dueDate">Prazo</option>
          <option value="priority">Prioridade</option>
          <option value="title">Título</option>
        </select>
      </div>

      <div className="space-y-4">
        {groups.map(({ col, cards }) => (
          <section key={col.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <button onClick={() => toggle(col.id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
              {collapsed.has(col.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
              <span className="rounded px-2 py-0.5 text-xs text-white" style={{ background: col.color }}>
                {col.name}
              </span>
              <span className="text-xs font-normal text-zinc-500">{cards.length}</span>
            </button>

            {!collapsed.has(col.id) && (
              <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed text-sm">
                <thead className="border-y border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">Nome</th>
                    <th className="w-36 px-2 font-medium">Status</th>
                    <th className="w-32 px-2 font-medium">Prioridade</th>
                    <th className="w-32 px-2 font-medium">Prazo</th>
                    <th className="w-44 px-2 font-medium">Etiquetas</th>
                    <th className="w-20 px-2 font-medium">Checklist</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {cards.map((card) => {
                    const done = card.checklist.filter((i) => i.done).length;
                    const due = card.dueDate ? (card.completedAt ? 'later' : dueState(card.dueDate)) : null;
                    return (
                      <tr key={card.id} className="group hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-1.5">
                          <button onClick={() => onOpenCard(card.id)} className="flex w-full items-center gap-2 text-left">
                            {card.color && <span className="h-4 w-1 shrink-0 rounded" style={{ background: card.color }} />}
                            <span className={`truncate ${card.completedAt ? 'text-zinc-400 line-through' : ''}`}>{card.title}</span>
                          </button>
                        </td>
                        <td className="px-2">
                          <select className={cellSelect} value={card.columnId} onChange={(e) => move.mutate({ id: card.id, columnId: e.target.value })}>
                            {board.columns.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2">
                          <select
                            className={`${cellSelect} ${card.priority !== 'none' ? PRIORITY_META[card.priority].className : 'text-zinc-500'}`}
                            value={card.priority}
                            onChange={(e) => update.mutate({ id: card.id, patch: { priority: e.target.value as Priority } })}
                          >
                            {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                              <option key={p} value={p}>
                                {PRIORITY_META[p].label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2">
                          <label className="relative block cursor-pointer">
                            {card.dueDate && due ? (
                              <span className={`inline-block rounded px-1.5 py-0.5 text-xs ${DUE_CLASS[due]}`}>{formatDue(card.dueDate, true)}</span>
                            ) : (
                              <span className="text-xs text-zinc-400 opacity-0 group-hover:opacity-100">+ prazo</span>
                            )}
                            <input
                              type="date"
                              className="absolute inset-0 cursor-pointer opacity-0"
                              value={toLocalInput(card.dueDate).slice(0, 10)}
                              onChange={(e) =>
                                update.mutate({ id: card.id, patch: { dueDate: e.target.value ? new Date(`${e.target.value}T18:00`).toISOString() : null } })
                              }
                            />
                          </label>
                        </td>
                        <td className="px-2">
                          <div className="flex gap-1 overflow-hidden">
                            {card.labelIds.map((id) => {
                              const l = labels.get(id);
                              return l ? (
                                <span key={id} className="truncate rounded px-1.5 py-0.5 text-[11px] text-white" style={{ background: l.color }}>
                                  {l.name}
                                </span>
                              ) : null;
                            })}
                          </div>
                        </td>
                        <td className="px-2 text-xs text-zinc-500">
                          {card.checklist.length > 0 && (
                            <span className={`flex items-center gap-1 ${done === card.checklist.length ? 'text-emerald-500' : ''}`}>
                              <CheckSquare className="size-3" /> {done}/{card.checklist.length}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td colSpan={6} className="px-3 py-1.5">
                      {adding === col.id ? (
                        <input
                          autoFocus
                          className="w-full rounded border border-accent-500 bg-transparent px-2 py-1 text-sm outline-none"
                          placeholder="Título do card · Enter para salvar"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newTitle.trim()) create.mutate({ columnId: col.id, title: newTitle.trim() });
                            if (e.key === 'Escape') setAdding(null);
                          }}
                          onBlur={() => setAdding(null)}
                        />
                      ) : (
                        <button onClick={() => setAdding(col.id)} className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                          <Plus className="size-3.5" /> Adicionar card
                        </button>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
