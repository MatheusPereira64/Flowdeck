import type { BoardDetail } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { backgroundCss, GRADIENTS, SOLID_BACKGROUNDS } from '../lib/backgrounds';
import { SWATCHES } from '../lib/format';
import { Button, ColorPicker, inputClass, Modal } from './ui';

export function BoardSettingsModal({ open, board, onClose, onDeleted }: { open: boolean; board: BoardDetail; onClose: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState(board.description);
  const [color, setColor] = useState<string | null>(board.color);
  const [background, setBackground] = useState(board.background);
  const [imageUrl, setImageUrl] = useState('');
  useEffect(() => {
    if (open) {
      setName(board.name);
      setDescription(board.description);
      setColor(board.color);
      setBackground(board.background);
      setImageUrl(/^https?:/.test(board.background) ? board.background : '');
    }
  }, [open, board]);
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['boards'] });
    qc.invalidateQueries({ queryKey: ['board', board.id] });
  };
  const save = useMutation({
    mutationFn: () => api.boards.update(board.id, { name: name.trim() || board.name, description, color: color ?? board.color, background }),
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

  const swatch = (value: string, title: string, css: string) => (
    <button
      key={value || 'default'}
      type="button"
      title={title}
      onClick={() => setBackground(value)}
      className={`h-12 rounded-md border border-zinc-200 dark:border-zinc-700 ${background === value ? 'ring-2 ring-accent-500 ring-offset-2 dark:ring-offset-zinc-900' : ''}`}
      style={{ background: css }}
    />
  );

  return (
    <Modal open={open} onClose={onClose} title="Configurações do quadro" wide>
      <div className="grid gap-6 text-sm md:grid-cols-2">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-medium">Nome</span>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Descrição</span>
            <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="space-y-1">
            <span className="font-medium">Cor do quadro</span>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          <LabelManager board={board} />
        </div>

        <div className="space-y-2">
          <span className="font-medium">Fundo</span>
          <div
            className="flex h-24 items-start gap-1.5 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700"
            style={{ background: backgroundCss(background) ?? 'transparent' }}
          >
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-14 w-1/4 rounded bg-zinc-100/90 dark:bg-zinc-950/80" />
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {swatch('', 'Padrão (Aparência)', 'repeating-linear-gradient(45deg, transparent 0 6px, rgba(127,127,127,.15) 6px 12px)')}
            {Object.entries(GRADIENTS).map(([k, g]) => swatch(`grad:${k}`, g.label, g.css))}
          </div>
          <div className="grid grid-cols-8 gap-2">
            {SOLID_BACKGROUNDS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setBackground(c)}
                className={`h-7 rounded ${background === c ? 'ring-2 ring-accent-500 ring-offset-2 dark:ring-offset-zinc-900' : ''}`}
                style={{ background: c }}
                title={c}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <input className={inputClass} placeholder="URL de imagem (https://...)" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
            <Button type="button" onClick={() => /^https?:\/\//.test(imageUrl.trim()) && setBackground(imageUrl.trim())}>
              Usar
            </Button>
          </div>
        </div>
      </div>
      {(save.error || remove.error) && <p className="mt-3 text-sm text-red-500">{(save.error ?? remove.error)!.message}</p>}
      <div className="mt-6 flex justify-between">
        <Button variant="danger" onClick={() => confirm(`Excluir o quadro "${board.name}" com todas as colunas e cards?`) && remove.mutate()}>
          Excluir quadro
        </Button>
        <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
          Salvar
        </Button>
      </div>
    </Modal>
  );
}

/** Etiquetas (tags) do quadro: criar, renomear, recolorir e excluir. */
function LabelManager({ board }: { board: BoardDetail }) {
  const qc = useQueryClient();
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string | null>(SWATCHES[0]!);
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['board', board.id] });
  const create = useMutation({
    mutationFn: () => api.labels.create(board.id, { name: newName.trim(), color: newColor ?? undefined }),
    onSuccess: () => {
      setNewName('');
      refresh();
    },
  });
  const update = useMutation({ mutationFn: (v: { id: string; name?: string; color?: string }) => api.labels.update(v.id, v), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.labels.remove(id), onSuccess: refresh });

  return (
    <div className="space-y-2">
      <span className="font-medium">Etiquetas</span>
      <ul className="space-y-1">
        {board.labels.map((l) => (
          <li key={l.id} className="space-y-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(editing === l.id ? null : l.id)}
                className="h-7 flex-1 truncate rounded-sm px-2 text-left text-xs font-semibold text-white"
                style={{ background: l.color }}
                title="Editar cor"
              >
                {l.name}
              </button>
              <input
                className={`${inputClass} w-28`}
                defaultValue={l.name}
                onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && update.mutate({ id: l.id, name: e.target.value.trim() })}
              />
              <button type="button" onClick={() => confirm(`Excluir a etiqueta "${l.name}"?`) && remove.mutate(l.id)} className="rounded p-1 text-red-500 hover:bg-red-500/10" aria-label="Excluir etiqueta">
                <Trash2 className="size-3.5" />
              </button>
            </div>
            {editing === l.id && <ColorPicker value={l.color} onChange={(c) => c && update.mutate({ id: l.id, color: c })} />}
          </li>
        ))}
      </ul>
      <form
        className="space-y-1.5 rounded-md border border-dashed border-zinc-300 p-2 dark:border-zinc-700"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) create.mutate();
        }}
      >
        <div className="flex gap-2">
          <input className={inputClass} placeholder="Nova etiqueta (ex.: Frontend)" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Button type="submit" disabled={!newName.trim()}>
            <Plus className="size-4" />
          </Button>
        </div>
        <ColorPicker value={newColor} onChange={setNewColor} />
      </form>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  'board.created': 'criou o quadro',
  'automation.created': 'criou uma automação',
  'card.blocked': 'marcou um bloqueio',
  'card.unblocked': 'removeu um bloqueio',
  'card.attachment_added': 'anexou um arquivo',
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
                a.actor.startsWith('automation:') ? 'bg-amber-500/15 text-amber-500' : a.actor.startsWith('agent') ? 'bg-violet-500/15 text-violet-500' : 'bg-zinc-500/15 text-zinc-500'
              }`}
              title={a.actor}
            >
              {a.actor === 'user' ? 'você' : a.actor.startsWith('automation:') ? '⚡ automação' : a.actor}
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
