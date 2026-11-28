import type { BoardDetail } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Button, ColorPicker, inputClass, Modal } from './ui';

export function BoardSettingsModal({ open, board, onClose, onDeleted }: { open: boolean; board: BoardDetail; onClose: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState(board.description);
  const [color, setColor] = useState<string | null>(board.color);
  useEffect(() => {
    if (open) {
      setName(board.name);
      setDescription(board.description);
      setColor(board.color);
    }
  }, [open, board]);
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['boards'] });
    qc.invalidateQueries({ queryKey: ['board', board.id] });
  };
  const save = useMutation({
    mutationFn: () => api.boards.update(board.id, { name: name.trim() || board.name, description, color: color ?? board.color }),
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.boards.remove(board.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['boards'] });
      onDeleted();
    },
  });
  return (
    <Modal open={open} onClose={onClose} title="Configurações do quadro">
      <div className="space-y-4 text-sm">
        <label className="block space-y-1">
          <span className="font-medium">Nome</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Descrição</span>
          <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="space-y-1">
          <span className="font-medium">Cor</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <div className="flex justify-between">
          <Button
            variant="danger"
            onClick={() => confirm(`Excluir o quadro "${board.name}" com todas as colunas e cards?`) && remove.mutate()}
          >
            Excluir quadro
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const ACTION_LABEL: Record<string, string> = {
  'board.created': 'criou o quadro',
  'board.updated': 'editou o quadro',
  'column.created': 'criou uma coluna',
  'column.updated': 'editou uma coluna',
  'column.moved': 'reordenou colunas',
  'column.deleted': 'excluiu uma coluna',
  'card.created': 'criou o card',
  'card.updated': 'editou o card',
  'card.moved': 'moveu o card',
  'card.deleted': 'excluiu o card',
};

export function ActivityModal({ open, boardId, onClose }: { open: boolean; boardId: string; onClose: () => void }) {
  const activity = useQuery({ queryKey: ['activity', boardId], queryFn: () => api.boards.activity(boardId), enabled: open });
  return (
    <Modal open={open} onClose={onClose} title="Histórico do quadro">
      <ul className="max-h-[60vh] space-y-2 overflow-y-auto text-sm">
        {activity.data?.map((a) => (
          <li key={a.id} className="flex gap-2">
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                a.actor.startsWith('agent') ? 'bg-violet-500/15 text-violet-500' : 'bg-zinc-500/15 text-zinc-500'
              }`}
            >
              {a.actor === 'user' ? 'você' : a.actor}
            </span>
            <span className="flex-1">
              {ACTION_LABEL[a.action] ?? a.action}
              {typeof a.payload.title === 'string' && <strong> {a.payload.title}</strong>}
              {typeof a.payload.toName === 'string' && <> para {a.payload.toName}</>}
            </span>
            <time className="shrink-0 text-xs text-zinc-500">{new Date(a.createdAt).toLocaleString('pt-BR')}</time>
          </li>
        ))}
        {activity.data?.length === 0 && <li className="text-zinc-500">Sem atividade ainda.</li>}
      </ul>
    </Modal>
  );
}
