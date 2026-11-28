import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, ColorPicker, EmptyState, ErrorBox, inputClass, Modal, PageHeader } from '../components/ui';
import { api } from '../lib/api';

export function BoardsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string | null>('#6366f1');

  const create = useMutation({
    mutationFn: () => api.boards.create({ name, description, color: color ?? undefined }),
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
      <div className="flex-1 overflow-y-auto p-6">
        {boards.error ? (
          <ErrorBox error={boards.error} />
        ) : boards.data?.length === 0 ? (
          <EmptyState>Nenhum quadro ainda. Crie o primeiro para organizar sua rotina.</EmptyState>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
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
          {create.error && <p className="text-sm text-red-500">{create.error.message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
              Criar quadro
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
