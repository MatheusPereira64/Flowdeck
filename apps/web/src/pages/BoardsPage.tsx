import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, ColorPicker, EmptyState, ErrorBox, inputClass, Modal, PageHeader } from '../components/ui';
import { api } from '../lib/api';

const TEMPLATES = [
  { name: 'Projeto', columns: ['Backlog', 'A fazer', 'Em andamento', 'Em revisão', 'Concluído'] },
  { name: 'Simples', columns: ['A fazer', 'Fazendo', 'Concluído'] },
  { name: 'Rotina', columns: ['Hoje', 'Esta semana', 'Depois', 'Feito'] },
  { name: 'Estudos', columns: ['Quero aprender', 'Estudando', 'Praticando', 'Dominado'] },
];

export function BoardsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const [open, setOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  // "+ Criar → Quadro" na barra lateral abre o modal via ?new=1
  useEffect(() => {
    if (params.get('new') === '1') {
      setOpen(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string | null>('#6366f1');
  const [columns, setColumns] = useState<string[]>(TEMPLATES[0]!.columns);
  const [newCol, setNewCol] = useState('');

  const create = useMutation({
    mutationFn: () => api.boards.create({ name, description, color: color ?? undefined, columns }),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ['boards'] });
      setOpen(false);
      setName('');
      setDescription('');
      navigate(`/boards/${b.id}`);
    },
  });

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Quadros"
        subtitle="Projetos, rotina e deveres pessoais"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus className="size-4" /> Novo quadro
          </Button>
        }
      />
      <div className="flex-1 overflow-y-auto p-3 md:p-6">
        {boards.error ? (
          <ErrorBox error={boards.error} />
        ) : boards.data?.length === 0 ? (
          <EmptyState>Nenhum quadro ainda. Crie o primeiro para organizar sua rotina.</EmptyState>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-3 md:gap-4">
            {boards.data?.map((b) => (
              <Link
                key={b.id}
                to={`/boards/${b.id}`}
                className="group overflow-hidden rounded-xl border border-zinc-200 bg-white transition hover:-translate-y-0.5 hover:shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="h-16" style={{ background: `linear-gradient(135deg, ${b.color}, ${b.color}99)` }} />
                <div className="p-4">
                  <div className="font-medium">{b.name}</div>
                  {b.description && <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{b.description}</p>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Novo quadro">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Nome</span>
            <input autoFocus className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Descrição</span>
            <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="space-y-1 text-sm">
            <span className="font-medium">Cor</span>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          <div className="space-y-2 text-sm">
            <span className="font-medium">Colunas (status)</span>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setColumns(t.columns)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    columns.join() === t.columns.join() ? 'border-accent-500 bg-accent-500/10 text-accent-500' : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <ol className="flex flex-wrap items-center gap-1">
              {columns.map((c, i) => (
                <li key={`${c}-${i}`} className="flex items-center gap-1 rounded-md bg-zinc-100 py-0.5 pr-1 pl-2 text-xs dark:bg-zinc-800">
                  {c}
                  {i === columns.length - 1 && <span className="text-emerald-500" title="Coluna de concluídos">✓</span>}
                  <button type="button" onClick={() => setColumns(columns.filter((_, j) => j !== i))} aria-label={`Remover ${c}`}>
                    <X className="size-3 text-zinc-400" />
                  </button>
                </li>
              ))}
              <input
                className="w-32 rounded-md border border-dashed border-zinc-300 bg-transparent px-2 py-0.5 text-xs outline-none dark:border-zinc-700"
                placeholder="+ coluna, Enter"
                value={newCol}
                onChange={(e) => setNewCol(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newCol.trim()) setColumns([...columns, newCol.trim()]);
                    setNewCol('');
                  }
                }}
              />
            </ol>
            <p className="text-xs text-zinc-500">A última coluna é a de concluídos. Você pode renomear clicando no nome da coluna no quadro.</p>
          </div>
          {create.error && <p className="text-sm text-red-500">{create.error.message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || columns.length === 0 || create.isPending}>
              Criar quadro
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
