import type { BoardDetail, Card, ChecklistItem, Priority } from '@kanban/core/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type CardPatch } from '../lib/api';
import { fromLocalInput, PRIORITY_META, SWATCHES, toLocalInput, uid } from '../lib/format';
import { Button, ColorPicker, inputClass, Modal } from './ui';

type Props = { card: Card | null; board: BoardDetail; onClose: () => void };

export function CardModal({ card, board, onClose }: Props) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Card | null>(card);
  const [newItem, setNewItem] = useState('');
  const [newLabel, setNewLabel] = useState('');

  useEffect(() => setForm(card), [card]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['board', board.id] });
    qc.invalidateQueries({ queryKey: ['agenda'] });
  };

  const save = useMutation({
    mutationFn: (patch: CardPatch) => api.cards.update(card!.id, patch),
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.cards.remove(card!.id),
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });
  const addLabel = useMutation({
    mutationFn: (name: string) => api.labels.create(board.id, { name, color: SWATCHES[board.labels.length % SWATCHES.length] }),
    onSuccess: (label) => {
      setForm((f) => (f ? { ...f, labelIds: [...f.labelIds, label.id] } : f));
      setNewLabel('');
      qc.invalidateQueries({ queryKey: ['board', board.id] });
    },
  });

  if (!form || !card) return null;
  const set = <K extends keyof Card>(k: K, v: Card[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setChecklist = (fn: (items: ChecklistItem[]) => ChecklistItem[]) => set('checklist', fn(form.checklist));
  const column = board.columns.find((c) => c.id === card.columnId);

  const submit = () =>
    save.mutate({
      title: form.title.trim() || card.title,
      description: form.description,
      priority: form.priority,
      color: form.color,
      startDate: form.startDate,
      dueDate: form.dueDate,
      checklist: form.checklist.filter((i) => i.text.trim()),
      labelIds: form.labelIds,
    });

  return (
    <Modal open onClose={onClose} wide title={<span className="text-sm font-normal text-zinc-500">em {column?.name}</span>}>
      <div
        className="grid gap-6 md:grid-cols-[1fr_220px]"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
        }}
      >
        <div className="space-y-4">
          <input
            className="w-full bg-transparent text-xl font-semibold outline-none"
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={300}
          />
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Descrição</span>
            <textarea
              className={inputClass}
              rows={5}
              value={form.description}
              placeholder="Detalhes, links, notas... (Markdown simples)"
              onChange={(e) => set('description', e.target.value)}
            />
          </label>

          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium">Checklist</span>
              {form.checklist.length > 0 && (
                <span className="text-xs text-zinc-500">
                  {form.checklist.filter((i) => i.done).length}/{form.checklist.length}
                </span>
              )}
            </div>
            {form.checklist.map((item) => (
              <div key={item.id} className="group flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) => setChecklist((l) => l.map((i) => (i.id === item.id ? { ...i, done: e.target.checked } : i)))}
                  className="size-4 accent-accent-500"
                />
                <input
                  className={`flex-1 bg-transparent outline-none ${item.done ? 'text-zinc-400 line-through' : ''}`}
                  value={item.text}
                  onChange={(e) => setChecklist((l) => l.map((i) => (i.id === item.id ? { ...i, text: e.target.value } : i)))}
                />
                <button
                  onClick={() => setChecklist((l) => l.filter((i) => i.id !== item.id))}
                  className="opacity-0 group-hover:opacity-100"
                  aria-label="Remover item"
                >
                  <X className="size-3.5 text-zinc-400" />
                </button>
              </div>
            ))}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItem.trim()) return;
                setChecklist((l) => [...l, { id: uid(), text: newItem.trim(), done: false }]);
                setNewItem('');
              }}
            >
              <input className={inputClass} value={newItem} placeholder="Novo item" onChange={(e) => setNewItem(e.target.value)} />
              <Button type="submit" aria-label="Adicionar item">
                <Plus className="size-4" />
              </Button>
            </form>
          </div>
        </div>

        <aside className="space-y-4 text-sm">
          <label className="block space-y-1">
            <span className="font-medium">Prioridade</span>
            <select className={inputClass} value={form.priority} onChange={(e) => set('priority', e.target.value as Priority)}>
              {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Início</span>
            <input
              type="datetime-local"
              className={inputClass}
              value={toLocalInput(form.startDate)}
              onChange={(e) => set('startDate', fromLocalInput(e.target.value))}
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Prazo</span>
            <input
              type="datetime-local"
              className={inputClass}
              value={toLocalInput(form.dueDate)}
              onChange={(e) => set('dueDate', fromLocalInput(e.target.value))}
            />
          </label>
          <div className="space-y-1">
            <span className="font-medium">Etiquetas</span>
            <div className="flex flex-wrap gap-1">
              {board.labels.map((l) => {
                const active = form.labelIds.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => set('labelIds', active ? form.labelIds.filter((x) => x !== l.id) : [...form.labelIds, l.id])}
                    className={`rounded-sm px-2 py-0.5 text-xs font-semibold text-white transition ${active ? '' : 'opacity-35 hover:opacity-70'}`}
                    style={{ background: l.color }}
                  >
                    {l.name}
                  </button>
                );
              })}
            </div>
            <form
              className="flex gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (newLabel.trim()) addLabel.mutate(newLabel.trim());
              }}
            >
              <input className={inputClass} placeholder="Nova etiqueta" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
            </form>
          </div>
          <div className="space-y-1">
            <span className="font-medium">Capa</span>
            <ColorPicker allowNone value={form.color} onChange={(c) => set('color', c)} />
          </div>
          <div className="flex flex-col gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <Button variant="ghost" className="justify-start" onClick={() => save.mutate({ archived: true })}>
              <Archive className="size-4" /> Arquivar
            </Button>
            <Button
              variant="danger"
              className="justify-start"
              onClick={() => confirm('Excluir este card permanentemente?') && remove.mutate()}
            >
              <Trash2 className="size-4" /> Excluir
            </Button>
          </div>
        </aside>
      </div>
      {(save.error || remove.error) && <p className="mt-3 text-sm text-red-500">{(save.error ?? remove.error)!.message}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={submit} disabled={save.isPending}>
          Salvar <kbd className="text-[10px] opacity-70">Ctrl+Enter</kbd>
        </Button>
      </div>
    </Modal>
  );
}
