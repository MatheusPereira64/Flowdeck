import type { Card, CardRef } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CornerLeftUp, Link2, Lock, Search, Unlock, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { Popover } from './Popover';

export function useCardRelations(cardId: string) {
  return useQuery({ queryKey: ['relations', cardId], queryFn: () => api.relations.get(cardId) });
}

export function useOpenCard() {
  const navigate = useNavigate();
  return (ref: { id: string; boardId: string }) => navigate(`/boards/${ref.boardId}?card=${ref.id}`);
}

function RefRow({ r, onOpen, onRemove, removeLabel }: { r: CardRef; onOpen: () => void; onRemove?: () => void; removeLabel?: string }) {
  return (
    <li className="group flex items-center gap-2 rounded-md px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
      {r.done ? <CheckCircle2 className="size-4 shrink-0 text-emerald-500" /> : <Lock className="size-4 shrink-0 text-red-500" />}
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={`block truncate text-sm ${r.done ? 'text-zinc-400 line-through' : ''}`}>{r.title}</span>
        <span className="block truncate text-xs text-zinc-500">
          {r.boardName} · {r.columnName}
        </span>
      </button>
      {onRemove && (
        <button onClick={onRemove} className="rounded p-0.5 text-zinc-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100" aria-label={removeLabel}>
          <X className="size-3.5" />
        </button>
      )}
    </li>
  );
}

/** Banner "Subtarefa de", listas "Bloqueado por" e "Bloqueia". */
export function RelationsSection({ card, onChanged, part }: { card: Card; onChanged: () => void; part: 'parent' | 'lists' }) {
  const qc = useQueryClient();
  const rel = useCardRelations(card.id);
  const open = useOpenCard();
  const remove = useMutation({
    mutationFn: ({ cardId, blockedById }: { cardId: string; blockedById: string }) => api.relations.removeBlocker(cardId, blockedById),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['relations'] });
      onChanged();
    },
  });
  const r = rel.data;
  if (!r) return null;
  const openBlockers = r.blockedBy.filter((b) => !b.done).length;
  return (
    <>
      {part === 'parent' && r.parent && (
        <button
          onClick={() => open(r.parent!)}
          className="flex w-full items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 text-left text-sm hover:bg-zinc-200 sm:ml-9 sm:w-[calc(100%-2.25rem)] dark:bg-zinc-800 dark:hover:bg-zinc-700"
        >
          <CornerLeftUp className="size-4 shrink-0 text-zinc-500" />
          <span className="text-zinc-500">Subtarefa de</span>
          <span className="truncate font-medium">{r.parent.title}</span>
        </button>
      )}
      {part === 'lists' && (r.blockedBy.length > 0 || r.blocking.length > 0) && (
        <section className="space-y-3">
          {r.blockedBy.length > 0 && (
            <div>
              <h3 className={`mb-1 flex items-center gap-2 font-semibold ${openBlockers ? 'text-red-500' : ''}`}>
                {openBlockers ? <Lock className="size-4" /> : <Unlock className="size-4 text-emerald-500" />}
                {openBlockers ? `Bloqueado por ${openBlockers} card(s)` : 'Bloqueios resolvidos'}
              </h3>
              <ul className="sm:pl-6">
                {r.blockedBy.map((b) => (
                  <RefRow key={b.id} r={b} onOpen={() => open(b)} removeLabel="Remover bloqueio" onRemove={() => remove.mutate({ cardId: card.id, blockedById: b.id })} />
                ))}
              </ul>
            </div>
          )}
          {r.blocking.length > 0 && (
            <div>
              <h3 className="mb-1 flex items-center gap-2 font-semibold">
                <Link2 className="size-4 text-zinc-500" /> Bloqueia
              </h3>
              <ul className="sm:pl-6">
                {r.blocking.map((b) => (
                  <RefRow key={b.id} r={b} onOpen={() => open(b)} removeLabel="Remover bloqueio" onRemove={() => remove.mutate({ cardId: b.id, blockedById: card.id })} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** Busca um card para criar o vínculo (em qualquer quadro). */
export function BlockerPopover({ open, onClose, card, onChanged }: { open: boolean; onClose: () => void; card: Card; onChanged: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'blockedBy' | 'blocks'>('blockedBy');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 150);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!open) {
      setQ('');
      setError(null);
    }
  }, [open]);
  const results = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.search(debounced),
    enabled: open && debounced.length >= 2,
  });
  const add = useMutation({
    mutationFn: (otherId: string) => (mode === 'blockedBy' ? api.relations.addBlocker(card.id, otherId) : api.relations.addBlocker(otherId, card.id)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['relations'] });
      onChanged();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Erro'),
  });
  const cards = (results.data ?? []).filter((h) => h.type === 'card' && h.id !== card.id);
  return (
    <Popover open={open} onClose={onClose} title="Bloqueio" width="w-80">
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
        {(
          [
            ['blockedBy', 'Bloqueado por'],
            ['blocks', 'Bloqueia'],
          ] as const
        ).map(([m, l]) => (
          <button key={m} onClick={() => setMode(m)} className={`rounded-md py-1 ${mode === m ? 'bg-white shadow-sm dark:bg-zinc-900' : 'text-zinc-500'}`}>
            {l}
          </button>
        ))}
      </div>
      <p className="mb-2 text-xs text-zinc-500">
        {mode === 'blockedBy' ? 'Este card só pode avançar depois que o card escolhido for concluído.' : 'O card escolhido fica esperando este ser concluído.'}
      </p>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-zinc-400" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar card pelo título..."
          className="w-full rounded-md border border-zinc-300 bg-white py-1.5 pr-2 pl-8 text-sm outline-none focus:border-accent-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>
      <ul className="scrollbar-thin max-h-60 overflow-y-auto">
        {cards.map((h) => (
          <li key={h.id}>
            <button
              onClick={() => add.mutate(h.id)}
              disabled={add.isPending}
              className="w-full rounded-md px-2 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <span className={`block truncate text-sm ${h.done ? 'text-zinc-400 line-through' : ''}`}>{h.title}</span>
              <span className="block truncate text-xs text-zinc-500">{h.subtitle}</span>
            </button>
          </li>
        ))}
        {debounced.length >= 2 && !results.isFetching && cards.length === 0 && <li className="px-2 py-2 text-sm text-zinc-500">Nenhum card encontrado.</li>}
      </ul>
      {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
    </Popover>
  );
}
