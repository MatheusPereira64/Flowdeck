import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, inputClass, Modal, PageHeader } from './ui';

type Item = { id: string; name: string; updatedAt: string };

/** Lista genérica (desenhos / árvores) com criar, renomear e excluir. */
export function ItemList<T extends Item>({
  title,
  subtitle,
  newLabel,
  items,
  error,
  hrefFor,
  meta,
  onCreate,
  onRename,
  onDelete,
  emptyText,
}: {
  title: string;
  subtitle: string;
  newLabel: string;
  items: T[] | undefined;
  error: unknown;
  hrefFor: (item: T) => string;
  meta?: (item: T) => ReactNode;
  onCreate: (name: string) => void;
  onRename: (item: T, name: string) => void;
  onDelete: (item: T) => void;
  emptyText: string;
}) {
  const [dialog, setDialog] = useState<{ mode: 'create' } | { mode: 'rename'; item: T } | null>(null);
  const [name, setName] = useState('');

  const open = (d: typeof dialog) => {
    setName(d?.mode === 'rename' ? d.item.name : '');
    setDialog(d);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Button variant="primary" onClick={() => open({ mode: 'create' })}>
            <Plus className="size-4" /> {newLabel}
          </Button>
        }
      />
      <div className="flex-1 overflow-y-auto p-3 md:p-6">
        {error ? (
          <ErrorBox error={error} />
        ) : items?.length === 0 ? (
          <EmptyState>{emptyText}</EmptyState>
        ) : (
          <ul className="mx-auto max-w-3xl divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {items?.map((item) => (
              <li key={item.id} className="group flex items-center gap-3 px-4 py-3 text-sm">
                <Link to={hrefFor(item)} className="flex-1 truncate font-medium hover:text-accent-500">
                  {item.name}
                </Link>
                {meta?.(item)}
                <span className="hidden text-xs text-zinc-500 sm:inline">{new Date(item.updatedAt).toLocaleString('pt-BR')}</span>
                <button onClick={() => open({ mode: 'rename', item })} className="rounded p-1 opacity-100 hover:bg-zinc-100 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-zinc-800" aria-label="Renomear">
                  <Pencil className="size-3.5" />
                </button>
                <button
                  onClick={() => confirm(`Excluir "${item.name}"?`) && onDelete(item)}
                  className="rounded p-1 text-red-500 opacity-100 hover:bg-red-500/10 md:opacity-0 md:group-hover:opacity-100"
                  aria-label="Excluir"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Modal open={!!dialog} onClose={() => setDialog(null)} title={dialog?.mode === 'rename' ? 'Renomear' : newLabel}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n || !dialog) return;
            if (dialog.mode === 'create') onCreate(n);
            else onRename(dialog.item, n);
            setDialog(null);
          }}
        >
          <input autoFocus className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" maxLength={120} />
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={!name.trim()}>
              Salvar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
