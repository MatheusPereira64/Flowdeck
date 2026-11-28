import type { Card, Column, Label } from '@kanban/core/types';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, GripVertical, LayoutTemplate, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Popover } from './Popover';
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
      className={`flex max-h-full w-[85vw] shrink-0 snap-start flex-col rounded-xl sm:w-72 bg-zinc-100/90 shadow-sm backdrop-blur-sm dark:bg-zinc-950/80 ${isDragging ? 'opacity-40' : ''}`}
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
          <div className="flex items-center gap-1">
            <button
              onClick={() => setAdding(true)}
              className="flex flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="size-4" /> Adicionar card
            </button>
            <TemplatesButton columnId={column.id} boardId={column.boardId} />
          </div>
        )}
      </div>
    </div>
  );
}

function TemplatesButton({ columnId, boardId }: { columnId: string; boardId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const templates = useQuery({ queryKey: ['card-templates'], queryFn: api.cards.templates, enabled: open });
  const create = useMutation({
    mutationFn: (templateId: string) => api.cards.fromTemplate(columnId, templateId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['board', boardId] });
      setOpen(false);
    },
  });
  const remove = useMutation({ mutationFn: api.cards.removeTemplate, onSuccess: () => qc.invalidateQueries({ queryKey: ['card-templates'] }) });
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800" title="Criar a partir de template">
        <LayoutTemplate className="size-4" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} title="Templates de card" align="right" width="w-64">
        {templates.data?.length === 0 && <p className="text-xs text-zinc-500">Nenhum template ainda. Abra um card → ⋯ → Criar template.</p>}
        <ul className="space-y-1">
          {templates.data?.map((t) => (
            <li key={t.id} className="group flex items-center gap-1">
              <button onClick={() => create.mutate(t.id)} className="flex flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <span className="size-3 shrink-0 rounded-sm" style={{ background: t.color ?? '#a1a1aa' }} />
                <span className="truncate">{t.name}</span>
                {t.checklist.length > 0 && <span className="ml-auto text-xs text-zinc-500">{t.checklist.length} itens</span>}
              </button>
              <button onClick={() => confirm(`Excluir o template "${t.name}"?`) && remove.mutate(t.id)} className="rounded p-1 text-zinc-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100" aria-label="Excluir template">
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
