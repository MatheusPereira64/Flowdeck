import type { Column } from '@kanban/core/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Button, ColorPicker, inputClass, Modal } from './ui';

export function ColumnSettingsModal({ column, boardId, onClose }: { column: Column | null; boardId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [wip, setWip] = useState('');
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (!column) return;
    setName(column.name);
    setColor(column.color);
    setWip(column.wipLimit?.toString() ?? '');
    setIsDone(column.isDone);
  }, [column]);

  const done = () => {
    qc.invalidateQueries({ queryKey: ['board', boardId] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () =>
      api.columns.update(column!.id, {
        name: name.trim() || column!.name,
        color: color ?? column!.color,
        wipLimit: wip ? Math.max(1, parseInt(wip, 10)) : null,
        isDone,
      }),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.columns.remove(column!.id), onSuccess: done });

  return (
    <Modal open={!!column} onClose={onClose} title="Configurar coluna">
      <form
        className="space-y-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <label className="block space-y-1">
          <span className="font-medium">Nome</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="space-y-1">
          <span className="font-medium">Cor</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <label className="block space-y-1">
          <span className="font-medium">Limite WIP (opcional)</span>
          <input type="number" min={1} className={inputClass} value={wip} onChange={(e) => setWip(e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-accent-500" checked={isDone} onChange={(e) => setIsDone(e.target.checked)} />
          Coluna de concluídos (marca a data de conclusão dos cards)
        </label>
        {(save.error || remove.error) && <p className="text-red-500">{(save.error ?? remove.error)!.message}</p>}
        <div className="flex justify-between">
          <Button
            type="button"
            variant="danger"
            onClick={() => confirm(`Excluir a coluna "${column?.name}" e todos os seus cards?`) && remove.mutate()}
          >
            <Trash2 className="size-4" /> Excluir
          </Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
