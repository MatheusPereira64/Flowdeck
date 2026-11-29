import type { Activity, BoardDetail, Card, CardComment, ChecklistItem, Priority, Recurrence, RecurrenceFreq } from '@kanban/core/types';
import { describeRecurrence, nextDue } from '../lib/recurrence';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlignLeft,
  Archive,
  ArrowRight,
  CheckSquare,
  ChevronDown,
  Circle,
  CircleCheck,
  Clock,
  Copy,
  Flag,
  Image as ImageIcon,
  LayoutTemplate,
  MessageSquare,
  MoreHorizontal,
  Repeat,
  Paperclip,
  Plus,
  Share2,
  Tag,
  Trash2,
  X,
  Lock,
  SquareArrowOutUpRight,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, attachmentUrl, isImageMime, type CardPatch } from '../lib/api';
import { AttachmentsSection, FileDropZone, filesFromClipboard, useAttachments } from './Attachments';
import { BlockerPopover, RelationsSection, useOpenCard } from './CardRelations';
import { DUE_CLASS, dueState, formatDue, fromLocalInput, PRIORITY_META, SWATCHES, toLocalInput, uid } from '../lib/format';
import { renderMarkdown } from '../lib/markdown';
import { Popover } from './Popover';
import { Button, ColorPicker, inputClass } from './ui';

type Props = { card: Card | null; board: BoardDetail; onClose: () => void };

const ACTION_TEXT: Record<string, string> = {
  'card.created': 'criou este card em',
  'card.updated': 'editou o card',
  'card.moved': 'moveu este card para',
  'card.moved_in': 'trouxe este card de outro quadro para',
  'card.moved_out': 'moveu este card para outro quadro',
  'card.commented': 'comentou',
  'card.blocked': 'marcou um bloqueio em',
  'card.unblocked': 'removeu um bloqueio de',
  'card.attachment_added': 'anexou',
  'card.attachment_removed': 'removeu o anexo',
  'card.recurred': 'criou esta ocorrência (card recorrente)',
};

const btn =
  'inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

/** Tela do card no estilo Trello: capa, status, ações, etiquetas, datas, descrição, checklist e comentários. */
export function CardModal({ card, board, onClose }: Props) {
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, onClose]);
  if (!card) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-2 sm:p-6 sm:pt-[5vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={card.title}
        className="mb-8 w-full max-w-5xl rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <CardBody key={card.id} card={card} board={board} onClose={onClose} />
      </div>
    </div>
  );
}

function CardBody({ card, board, onClose }: { card: Card; board: BoardDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['board', board.id] });
    qc.invalidateQueries({ queryKey: ['agenda'] });
    qc.invalidateQueries({ queryKey: ['card-activity', card.id] });
    qc.invalidateQueries({ queryKey: ['relations'] });
  };
  const openCard = useOpenCard();
  const convert = useMutation({ mutationFn: (itemId: string) => api.relations.convertItem(card.id, itemId), onSuccess: refresh });
  const update = useMutation({ mutationFn: (patch: CardPatch) => api.cards.update(card.id, patch), onSuccess: refresh });
  const move = useMutation({ mutationFn: (columnId: string) => api.cards.move(card.id, columnId, 0), onSuccess: refresh });

  const [pop, setPop] = useState<null | 'cover' | 'actions' | 'labels' | 'dates' | 'priority' | 'add' | 'repeat' | 'blocker'>(null);
  const close = () => setPop(null);
  const [showChecklist, setShowChecklist] = useState(card.checklist.length > 0);

  const column = board.columns.find((c) => c.id === card.columnId);
  const doneColumn = board.columns.find((c) => c.isDone) ?? board.columns.at(-1);
  const firstOpen = board.columns.find((c) => !c.isDone) ?? board.columns[0];
  const labelsById = new Map(board.labels.map((l) => [l.id, l]));
  const due = card.dueDate ? (card.completedAt ? null : dueState(card.dueDate)) : null;

  const att = useAttachments({ cardId: card.id }, refresh);
  const fileRef = useRef<HTMLInputElement>(null);
  const pickFiles = () => {
    close();
    fileRef.current?.click();
  };
  const coverImg = card.coverAttachmentId;
  const tall = !!(card.color || coverImg);
  const imageAtts = att.items.filter((a) => isImageMime(a.mime));

  const toggleComplete = () => {
    const target = card.completedAt ? firstOpen : doneColumn;
    if (target && target.id !== card.columnId) move.mutate(target.id);
  };

  return (
    <FileDropZone
      className="rounded-xl"
      label="Solte para anexar ao card"
      onFiles={(f) => att.upload.mutate(f)}
    >
    <div
      onPaste={(e) => {
        const files = filesFromClipboard(e);
        if (files.length) {
          e.preventDefault();
          att.upload.mutate(files);
        }
      }}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) att.upload.mutate(files);
        }}
      />
      {/* Capa */}
      <div
        className={`relative overflow-hidden rounded-t-xl ${coverImg ? 'h-44 bg-zinc-800' : card.color ? 'h-28' : 'h-14 border-b border-zinc-200 dark:border-zinc-800'}`}
        style={card.color ? { background: card.color } : undefined}
      >
        {coverImg && <img src={attachmentUrl(coverImg)} alt="" className="absolute inset-0 size-full object-contain" />}
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <label className="relative">
            <span className="sr-only">Status</span>
            <select
              value={card.columnId}
              onChange={(e) => move.mutate(e.target.value)}
              className="cursor-pointer appearance-none rounded-md bg-black/40 py-1 pr-7 pl-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-black/55"
            >
              {board.columns.map((c) => (
                <option key={c.id} value={c.id} className="text-zinc-900">
                  {c.name}
                  {c.isDone ? ' ✓' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1.5 right-2 size-4 text-white" />
          </label>
          <div className="flex items-center gap-1">
            <div className="relative">
              <IconBtn title="Capa" onClick={() => setPop(pop === 'cover' ? null : 'cover')} light={tall}>
                <ImageIcon className="size-4" />
              </IconBtn>
              <Popover open={pop === 'cover'} onClose={close} title="Capa" align="right">
                <div className="mb-2 h-12 rounded-md border border-zinc-200 dark:border-zinc-700" style={{ background: card.color ?? 'transparent' }} />
                <ColorPicker allowNone value={card.color} onChange={(c) => update.mutate({ color: c })} />
                <div className="mt-3 mb-1 text-xs font-semibold text-zinc-500">Imagem</div>
                {imageAtts.length > 0 && (
                  <div className="mb-2 grid grid-cols-3 gap-1.5">
                    {imageAtts.map((a) => (
                      <button
                        key={a.id}
                        title={a.filename}
                        onClick={() => update.mutate({ coverAttachmentId: coverImg === a.id ? null : a.id })}
                        className={`h-12 overflow-hidden rounded-md ring-offset-1 ring-offset-white dark:ring-offset-zinc-900 ${coverImg === a.id ? 'ring-2 ring-accent-500' : 'hover:opacity-80'}`}
                      >
                        <img src={attachmentUrl(a.id)} alt="" className="size-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <button onClick={pickFiles} className="flex-1 rounded-md bg-zinc-100 px-2 py-1.5 text-sm hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700">
                    Enviar imagem
                  </button>
                  {coverImg && (
                    <button onClick={() => update.mutate({ coverAttachmentId: null })} className="rounded-md px-2 py-1.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                      Remover
                    </button>
                  )}
                </div>
              </Popover>
            </div>
            <div className="relative">
              <IconBtn title="Ações" onClick={() => setPop(pop === 'actions' ? null : 'actions')} light={tall}>
                <MoreHorizontal className="size-4" />
              </IconBtn>
              <ActionsMenu open={pop === 'actions'} onClose={close} card={card} board={board} onDone={onClose} />
            </div>
            <IconBtn title="Fechar" onClick={onClose} light={tall}>
              <X className="size-4" />
            </IconBtn>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6 p-4 sm:p-6">
          <RelationsSection part="parent" card={card} onChanged={refresh} />

          {/* Título */}
          <div className="flex items-start gap-3">
            <button
              onClick={toggleComplete}
              className="mt-1.5 shrink-0 text-zinc-400 hover:text-emerald-500"
              title={card.completedAt ? 'Reabrir' : `Concluir (mover para ${doneColumn?.name})`}
            >
              {card.completedAt ? <CircleCheck className="size-6 fill-emerald-500 text-white dark:text-zinc-900" /> : <Circle className="size-6" />}
            </button>
            <TitleEditor value={card.title} onSave={(title) => update.mutate({ title })} />
          </div>

          {/* Ações rápidas */}
          <div className="flex flex-wrap gap-2 sm:pl-9">
            <div className="relative">
              <button className={btn} onClick={() => setPop(pop === 'add' ? null : 'add')}>
                <Plus className="size-4" /> Adicionar
              </button>
              <Popover open={pop === 'add'} onClose={close} title="Adicionar ao card" width="w-64">
                <div className="space-y-1">
                  <MenuItem icon={<Tag className="size-4" />} label="Etiquetas" hint="Organize e filtre" onClick={() => setPop('labels')} />
                  <MenuItem icon={<Clock className="size-4" />} label="Datas" hint="Início, prazo e lembrete" onClick={() => setPop('dates')} />
                  <MenuItem
                    icon={<CheckSquare className="size-4" />}
                    label="Checklist"
                    hint="Subtarefas"
                    onClick={() => {
                      setShowChecklist(true);
                      close();
                    }}
                  />
                  <MenuItem icon={<Flag className="size-4" />} label="Prioridade" hint="Urgente, alta, média..." onClick={() => setPop('priority')} />
                  <MenuItem icon={<Repeat className="size-4" />} label="Repetir" hint="Todo dia, semana, mês..." onClick={() => setPop('repeat')} />
                  <MenuItem icon={<Lock className="size-4" />} label="Bloqueio" hint="Depende de outro card" onClick={() => setPop('blocker')} />
                  <MenuItem icon={<Paperclip className="size-4" />} label="Anexo" hint="Imagens, PDFs e arquivos" onClick={pickFiles} />
                  <MenuItem icon={<ImageIcon className="size-4" />} label="Capa" hint="Cor ou imagem no topo do card" onClick={() => setPop('cover')} />
                </div>
              </Popover>
              <LabelsPopover open={pop === 'labels'} onClose={close} card={card} board={board} onChange={(labelIds) => update.mutate({ labelIds })} />
              <DatesPopover open={pop === 'dates'} onClose={close} card={card} onSave={(patch) => update.mutate(patch)} />
              <PriorityPopover open={pop === 'priority'} onClose={close} value={card.priority} onChange={(priority) => update.mutate({ priority })} />
              <RepeatPopover open={pop === 'repeat'} onClose={close} card={card} onSave={(recurrence) => update.mutate({ recurrence })} />
              <BlockerPopover open={pop === 'blocker'} onClose={close} card={card} onChanged={refresh} />
            </div>
            <button className={btn} onClick={() => setPop('dates')}>
              <Clock className="size-4" /> Datas
            </button>
            <button className={btn} onClick={() => setShowChecklist(true)}>
              <CheckSquare className="size-4" /> Checklist
            </button>
            <button className={btn} onClick={() => setPop('labels')}>
              <Tag className="size-4" /> Etiquetas
            </button>
            <button className={btn} onClick={() => setPop('repeat')}>
              <Repeat className="size-4" /> Repetir
            </button>
            <button className={btn} onClick={pickFiles}>
              <Paperclip className="size-4" /> Anexo
            </button>
            <button className={btn} onClick={() => setPop('blocker')}>
              <Lock className="size-4" /> Bloqueio
            </button>
          </div>

          {/* Metadados */}
          <div className="flex flex-wrap gap-x-6 gap-y-3 sm:pl-9">
            <Meta label="Etiquetas">
              <div className="flex flex-wrap items-center gap-1">
                {card.labelIds.map((id) => {
                  const l = labelsById.get(id);
                  return l ? (
                    <button key={id} onClick={() => setPop('labels')} className="h-8 rounded-sm px-3 text-sm font-semibold text-white" style={{ background: l.color }}>
                      {l.name}
                    </button>
                  ) : null;
                })}
                <button onClick={() => setPop('labels')} className="grid size-8 place-items-center rounded-sm bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700" aria-label="Adicionar etiqueta">
                  <Plus className="size-4" />
                </button>
              </div>
            </Meta>
            <Meta label="Prioridade">
              <button onClick={() => setPop('priority')} className={`h-8 rounded-md px-3 text-sm font-medium ${PRIORITY_META[card.priority].className}`}>
                {PRIORITY_META[card.priority].label}
              </button>
            </Meta>
            {(card.startDate || card.dueDate) && (
              <Meta label="Datas">
                <button onClick={() => setPop('dates')} className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-sm ${due ? DUE_CLASS[due] : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'}`}>
                  <Clock className="size-4" />
                  {card.startDate && formatDue(card.startDate)}
                  {card.startDate && card.dueDate && ' – '}
                  {card.dueDate && formatDue(card.dueDate, true)}
                  {card.completedAt ? ' · concluído' : due === 'overdue' ? ' · atrasado' : due === 'today' ? ' · hoje' : ''}
                </button>
              </Meta>
            )}
            {card.recurrence && (
              <Meta label="Repete">
                <button onClick={() => setPop('repeat')} className="flex h-8 items-center gap-1.5 rounded-md bg-accent-500/15 px-3 text-sm text-accent-500">
                  <Repeat className="size-4" /> {describeRecurrence(card.recurrence)}
                </button>
              </Meta>
            )}
            <Meta label="Lista">
              <span className="flex h-8 items-center gap-1.5 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: column?.color }} /> {column?.name}
              </span>
            </Meta>
          </div>

          <DescriptionEditor value={card.description} onSave={(description) => update.mutate({ description })} />

          <RelationsSection part="lists" card={card} onChanged={refresh} />

          {(att.items.length > 0 || att.upload.isPending || att.error) && (
            <AttachmentsSection att={att} coverId={coverImg} onSetCover={(id) => update.mutate({ coverAttachmentId: id })} />
          )}

          {(showChecklist || card.checklist.length > 0) && (
            <ChecklistEditor
              onConvert={(itemId) => convert.mutate(itemId)}
              converting={convert.isPending ? convert.variables : null}
              onOpenCard={(id) => openCard({ id, boardId: board.id })}
              items={card.checklist}
              onChange={(checklist) => update.mutate({ checklist })}
              onRemove={() => {
                if (card.checklist.length && !confirm('Excluir o checklist inteiro?')) return;
                update.mutate({ checklist: [] });
                setShowChecklist(false);
              }}
            />
          )}
          {update.error && <p className="text-sm text-red-500">{update.error.message}</p>}
        </div>

        <CommentsPanel card={card} />
      </div>
    </div>
    </FileDropZone>
  );
}

function IconBtn({ children, title, onClick, light }: { children: ReactNode; title: string; onClick: () => void; light?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`rounded-md p-1.5 ${light ? 'bg-black/30 text-white backdrop-blur hover:bg-black/50' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}
    >
      {children}
    </button>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative space-y-1">
      <div className="text-xs font-semibold text-zinc-500">{label}</div>
      {children}
    </div>
  );
}

function MenuItem({ icon, label, hint, onClick, danger }: { icon: ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 ${danger ? 'text-red-500' : ''}`}>
      <span className="mt-0.5 text-zinc-500">{icon}</span>
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      </span>
    </button>
  );
}

function TitleEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    const t = v.trim();
    if (t && t !== value) onSave(t);
    else setV(value);
  };
  return (
    <textarea
      ref={ref}
      value={v}
      rows={1}
      maxLength={300}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          ref.current?.blur();
        }
      }}
      className="w-full resize-none rounded-md bg-transparent px-1 text-2xl leading-tight font-bold outline-none [field-sizing:content] focus:ring-2 focus:ring-accent-500/50"
    />
  );
}

function DescriptionEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  useEffect(() => {
    if (!editing) setV(value);
  }, [value, editing]);
  const html = useMemo(() => renderMarkdown(value), [value]);
  const save = () => {
    if (v !== value) onSave(v);
    setEditing(false);
  };
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <AlignLeft className="size-5 text-zinc-500" />
        <h3 className="flex-1 font-semibold">Descrição</h3>
        {value && !editing && (
          <button className={btn} onClick={() => setEditing(true)}>
            Editar
          </button>
        )}
      </div>
      <div className="sm:pl-8">
        {editing ? (
          <div className="space-y-2">
            <textarea
              autoFocus
              value={v}
              onChange={(e) => setV(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              rows={8}
              placeholder="Markdown: **negrito**, - listas, [links](https://...)"
              className={`${inputClass} font-mono text-[13px]`}
            />
            <div className="flex gap-2">
              <Button variant="primary" onClick={save}>
                Salvar
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <span className="self-center text-xs text-zinc-500">Ctrl+Enter salva</span>
            </div>
          </div>
        ) : value ? (
          <div className="md-preview cursor-text text-sm" onClick={(e) => (e.target as HTMLElement).tagName !== 'A' && setEditing(true)} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="min-h-14 w-full rounded-md border border-zinc-300 bg-zinc-50 px-3 py-2 text-left text-sm text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/40 dark:hover:bg-zinc-800"
          >
            Adicione uma descrição mais detalhada...
          </button>
        )}
      </div>
    </section>
  );
}

function ChecklistEditor({
  items,
  onChange,
  onRemove,
  onConvert,
  onOpenCard,
  converting,
}: {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  onRemove: () => void;
  onConvert: (itemId: string) => void;
  onOpenCard: (cardId: string) => void;
  converting: string | null;
}) {
  const [hideDone, setHideDone] = useState(false);
  const [adding, setAdding] = useState(items.length === 0);
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const done = items.filter((i) => i.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const visible = hideDone ? items.filter((i) => !i.done) : items;

  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...items, { id: uid(), text: t, done: false }]);
    setText('');
  };

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <CheckSquare className="size-5 text-zinc-500" />
        <h3 className="flex-1 font-semibold">Checklist</h3>
        {done > 0 && (
          <button className={btn} onClick={() => setHideDone((v) => !v)}>
            {hideDone ? `Mostrar marcados (${done})` : 'Ocultar itens marcados'}
          </button>
        )}
        <button className={btn} onClick={onRemove}>
          Excluir
        </button>
      </div>
      <div className="flex items-center gap-3 sm:pl-0">
        <span className="w-8 text-right text-xs text-zinc-500">{pct}%</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div className={`h-full transition-all ${pct === 100 ? 'bg-emerald-500' : 'bg-accent-500'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="sm:pl-8">
        {visible.map((item) => (
          <li key={item.id} className="group flex items-start gap-2 rounded-md px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
            <input
              type="checkbox"
              checked={item.done}
              onChange={(e) => onChange(items.map((i) => (i.id === item.id ? { ...i, done: e.target.checked } : i)))}
              className="mt-1 size-4 shrink-0 accent-accent-500"
            />
            {editingId === item.id ? (
              <input
                autoFocus
                defaultValue={item.text}
                className={`${inputClass} py-0.5`}
                onBlur={(e) => {
                  const t = e.target.value.trim();
                  if (t && t !== item.text) onChange(items.map((i) => (i.id === item.id ? { ...i, text: t } : i)));
                  setEditingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingId(null);
                  }
                }}
              />
            ) : (
              <button onClick={() => setEditingId(item.id)} className={`flex-1 text-left text-sm ${item.done ? 'text-zinc-400 line-through' : ''}`}>
                {item.text}
              </button>
            )}
            {item.cardId ? (
              <button
                onClick={() => onOpenCard(item.cardId!)}
                className="flex shrink-0 items-center gap-1 rounded bg-accent-500/15 px-1.5 py-0.5 text-xs text-accent-500 hover:bg-accent-500/25"
                title="Abrir a subtarefa"
              >
                <SquareArrowOutUpRight className="size-3" /> card
              </button>
            ) : (
              <button
                onClick={() => onConvert(item.id)}
                disabled={converting === item.id}
                className="shrink-0 rounded p-0.5 text-zinc-400 hover:text-accent-500 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                title="Transformar em card (subtarefa)"
                aria-label="Transformar em card"
              >
                <SquareArrowOutUpRight className="size-3.5" />
              </button>
            )}
            <button
              onClick={() => onChange(items.filter((i) => i.id !== item.id))}
              className="rounded p-0.5 text-zinc-400 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
              aria-label="Remover item"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <div className="sm:pl-8">
        {adding ? (
          <div className="space-y-2">
            <input
              autoFocus
              className={inputClass}
              placeholder="Adicionar um item"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAdding(false);
                }
              }}
            />
            <div className="flex gap-2">
              <Button variant="primary" onClick={add}>
                Adicionar
              </Button>
              <Button variant="ghost" onClick={() => setAdding(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <button className={btn} onClick={() => setAdding(true)}>
            Adicionar um item
          </button>
        )}
      </div>
    </section>
  );
}

function LabelsPopover({
  open,
  onClose,
  card,
  board,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  card: Card;
  board: BoardDetail;
  onChange: (ids: string[]) => void;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string | null>(SWATCHES[board.labels.length % SWATCHES.length]!);
  const create = useMutation({
    mutationFn: () => api.labels.create(board.id, { name: newName.trim(), color: newColor ?? undefined }),
    onSuccess: (l) => {
      setNewName('');
      onChange([...card.labelIds, l.id]);
      qc.invalidateQueries({ queryKey: ['board', board.id] });
    },
  });
  const list = board.labels.filter((l) => l.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Popover open={open} onClose={onClose} title="Etiquetas">
      <input className={`${inputClass} mb-2`} placeholder="Buscar etiquetas..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-56 space-y-1 overflow-y-auto">
        {list.map((l) => {
          const on = card.labelIds.includes(l.id);
          return (
            <label key={l.id} className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-accent-500"
                checked={on}
                onChange={() => onChange(on ? card.labelIds.filter((x) => x !== l.id) : [...card.labelIds, l.id])}
              />
              <span className="h-8 flex-1 truncate rounded-sm px-3 leading-8 font-semibold text-white" style={{ background: l.color }}>
                {l.name}
              </span>
            </label>
          );
        })}
        {list.length === 0 && <p className="py-2 text-center text-xs text-zinc-500">Nenhuma etiqueta.</p>}
      </div>
      <form
        className="mt-3 space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) create.mutate();
        }}
      >
        <div className="text-xs font-semibold text-zinc-500">Criar etiqueta</div>
        <input className={inputClass} placeholder="Nome (ex.: Frontend)" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <ColorPicker value={newColor} onChange={setNewColor} />
        <Button type="submit" variant="primary" className="w-full" disabled={!newName.trim()}>
          Criar
        </Button>
      </form>
    </Popover>
  );
}

function DatesPopover({ open, onClose, card, onSave }: { open: boolean; onClose: () => void; card: Card; onSave: (p: CardPatch) => void }) {
  const [start, setStart] = useState('');
  const [due, setDue] = useState('');
  useEffect(() => {
    if (open) {
      setStart(toLocalInput(card.startDate));
      setDue(toLocalInput(card.dueDate));
    }
  }, [open, card.startDate, card.dueDate]);
  const quick = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(18, 0, 0, 0);
    setDue(toLocalInput(d.toISOString()));
  };
  return (
    <Popover open={open} onClose={onClose} title="Datas">
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-zinc-500">Data de início</span>
          <input type="datetime-local" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-zinc-500">Data de entrega</span>
          <input type="datetime-local" className={inputClass} value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1">
          {[
            ['Hoje', 0],
            ['Amanhã', 1],
            ['Em 1 semana', 7],
          ].map(([l, d]) => (
            <button key={l} type="button" onClick={() => quick(d as number)} className="rounded-full border border-zinc-300 px-2 py-0.5 text-xs dark:border-zinc-700">
              {l}
            </button>
          ))}
        </div>
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            onSave({ startDate: fromLocalInput(start), dueDate: fromLocalInput(due) });
            onClose();
          }}
        >
          Salvar
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => {
            onSave({ startDate: null, dueDate: null });
            onClose();
          }}
        >
          Remover datas
        </Button>
      </div>
    </Popover>
  );
}

const FREQS: { id: RecurrenceFreq; label: string }[] = [
  { id: 'daily', label: 'Diariamente' },
  { id: 'weekdays', label: 'Dias úteis (seg–sex)' },
  { id: 'weekly', label: 'Semanalmente' },
  { id: 'monthly', label: 'Mensalmente' },
  { id: 'interval', label: 'A cada N dias' },
];
const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEK_FULL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function RepeatPopover({ open, onClose, card, onSave }: { open: boolean; onClose: () => void; card: Card; onSave: (r: Recurrence | null) => void }) {
  const base = card.dueDate ? new Date(card.dueDate) : new Date();
  const [rule, setRule] = useState<Recurrence>({ freq: 'weekly', weekdays: [base.getDay()] });
  useEffect(() => {
    if (open) setRule(card.recurrence ?? { freq: 'weekly', weekdays: [base.getDay()] });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Recurrence>) => setRule((r) => ({ ...r, ...patch }));
  const valid = rule.freq !== 'weekly' || (rule.weekdays?.length ?? 0) > 0;
  const preview = valid ? nextDue(rule, card.dueDate ? new Date(card.dueDate) : null) : null;
  const unit = rule.freq === 'monthly' ? 'mês(es)' : rule.freq === 'weekly' ? 'semana(s)' : 'dia(s)';

  return (
    <Popover open={open} onClose={onClose} title="Repetir card" width="w-80">
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-1">
          {FREQS.map((f) => (
            <label key={f.id} className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 ${rule.freq === f.id ? 'bg-accent-500/10' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
              <input type="radio" name="freq" className="accent-accent-500" checked={rule.freq === f.id} onChange={() => set({ freq: f.id, interval: f.id === 'interval' ? 2 : 1 })} />
              {f.label}
            </label>
          ))}
        </div>
        {rule.freq === 'weekly' && (
          <div className="flex justify-between gap-1">
            {WEEK.map((d, i) => {
              const on = rule.weekdays?.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  title={WEEK_FULL[i]}
                  onClick={() => set({ weekdays: on ? rule.weekdays!.filter((x) => x !== i) : [...(rule.weekdays ?? []), i] })}
                  className={`size-8 rounded-full text-xs font-semibold ${on ? 'bg-accent-500 text-white' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        )}
        {rule.freq !== 'weekdays' && (
          <label className="flex items-center gap-2">
            A cada
            <input
              type="number"
              min={1}
              max={365}
              className={`${inputClass.replace('w-full ', '')} w-16`}
              value={rule.interval ?? 1}
              onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })}
            />
            {unit}
          </label>
        )}
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-zinc-500">Termina em (opcional)</span>
          <input type="date" className={inputClass} value={rule.until?.slice(0, 10) ?? ''} onChange={(e) => set({ until: e.target.value || null })} />
        </label>
        <div className="rounded-md bg-zinc-100 p-2 text-xs dark:bg-zinc-800">
          {!valid ? (
            <span className="text-red-500">Escolha ao menos um dia da semana.</span>
          ) : (
            <>
              <strong>{describeRecurrence(rule)}</strong>
              <br />
              Ao concluir, o próximo card será criado para{' '}
              {preview ? preview.toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '— (passou da data final)'}.
              {!card.dueDate && ' Dica: defina um prazo para fixar o horário.'}
            </>
          )}
        </div>
        <Button
          variant="primary"
          className="w-full"
          disabled={!valid}
          onClick={() => {
            onSave({ ...rule, weekdays: rule.freq === 'weekly' ? rule.weekdays : undefined });
            onClose();
          }}
        >
          Salvar
        </Button>
        {card.recurrence && (
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => {
              onSave(null);
              onClose();
            }}
          >
            Parar de repetir
          </Button>
        )}
      </div>
    </Popover>
  );
}

function PriorityPopover({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: Priority; onChange: (p: Priority) => void }) {
  return (
    <Popover open={open} onClose={onClose} title="Prioridade" width="w-56">
      <div className="space-y-1">
        {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
          <button
            key={p}
            onClick={() => {
              onChange(p);
              onClose();
            }}
            className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left ${PRIORITY_META[p].className} ${p === value ? 'ring-2 ring-accent-500' : ''}`}
          >
            {PRIORITY_META[p].label}
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** Menu ⋯: mover, copiar, template, compartilhar, arquivar e excluir. */
function ActionsMenu({ open, onClose, card, board, onDone }: { open: boolean; onClose: () => void; card: Card; board: BoardDetail; onDone: () => void }) {
  const qc = useQueryClient();
  const [panel, setPanel] = useState<null | 'move' | 'copy' | 'template'>(null);
  const [shared, setShared] = useState(false);
  const [targetBoard, setTargetBoard] = useState(board.id);
  const [targetColumn, setTargetColumn] = useState(card.columnId);
  const [position, setPosition] = useState(0);
  const [copyTitle, setCopyTitle] = useState(card.title);
  const [keepChecklist, setKeepChecklist] = useState(true);
  const [tplName, setTplName] = useState(card.title);

  useEffect(() => {
    if (!open) {
      setPanel(null);
      setShared(false);
      setTargetBoard(board.id);
      setTargetColumn(card.columnId);
      setCopyTitle(card.title);
    }
  }, [open, board.id, card.columnId, card.title]);

  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list, enabled: open });
  const target = useQuery({ queryKey: ['board', targetBoard], queryFn: () => api.boards.get(targetBoard), enabled: open && !!panel && panel !== 'template' });
  useEffect(() => {
    const cols = target.data?.columns;
    if (cols && !cols.some((c) => c.id === targetColumn)) setTargetColumn(cols[0]?.id ?? '');
  }, [target.data, targetColumn]);
  const targetCards = target.data?.columns.find((c) => c.id === targetColumn)?.cards.filter((c) => c.id !== card.id) ?? [];

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['board'] });
    qc.invalidateQueries({ queryKey: ['agenda'] });
  };
  const move = useMutation({
    mutationFn: () => api.cards.move(card.id, targetColumn, position),
    onSuccess: () => {
      refreshAll();
      onClose();
      if (targetBoard !== board.id) onDone();
    },
  });
  const copy = useMutation({
    mutationFn: () => api.cards.duplicate(card.id, { columnId: targetColumn, title: copyTitle, keepChecklist }),
    onSuccess: () => {
      refreshAll();
      onClose();
    },
  });
  const template = useMutation({
    mutationFn: () => api.cards.saveTemplate(card.id, tplName.trim()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['card-templates'] });
      onClose();
    },
  });
  const archive = useMutation({
    mutationFn: () => api.cards.update(card.id, { archived: true }),
    onSuccess: () => {
      refreshAll();
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.cards.remove(card.id),
    onSuccess: () => {
      refreshAll();
      onDone();
    },
  });

  const share = async () => {
    const url = `${location.origin}/boards/${board.id}?card=${card.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      prompt('Copie o link do card:', url);
    }
    setShared(true);
  };

  const destination = (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-zinc-500">Quadro</span>
        <select className={inputClass} value={targetBoard} onChange={(e) => setTargetBoard(e.target.value)}>
          {boards.data?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-[1fr_90px] gap-2">
        <label className="space-y-1">
          <span className="text-xs font-semibold text-zinc-500">Lista</span>
          <select className={inputClass} value={targetColumn} onChange={(e) => setTargetColumn(e.target.value)}>
            {target.data?.columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold text-zinc-500">Posição</span>
          <select className={inputClass} value={position} onChange={(e) => setPosition(Number(e.target.value))}>
            {Array.from({ length: targetCards.length + 1 }, (_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      {targetBoard !== board.id && card.labelIds.length > 0 && <p className="text-xs text-amber-500">As etiquetas não são levadas para outro quadro.</p>}
    </div>
  );

  return (
    <Popover
      open={open}
      onClose={onClose}
      align="right"
      width="w-72"
      title={panel === 'move' ? 'Mover card' : panel === 'copy' ? 'Copiar card' : panel === 'template' ? 'Criar template' : undefined}
    >
      {panel === null && (
        <div className="space-y-0.5">
          <MenuItem icon={<ArrowRight className="size-4" />} label="Mover" onClick={() => setPanel('move')} />
          <MenuItem icon={<Copy className="size-4" />} label="Copiar" onClick={() => setPanel('copy')} />
          <MenuItem icon={<LayoutTemplate className="size-4" />} label="Criar template" onClick={() => setPanel('template')} />
          <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
          <MenuItem icon={<Share2 className="size-4" />} label={shared ? 'Link copiado!' : 'Compartilhar'} hint={shared ? undefined : 'Copia o link do card'} onClick={share} />
          <MenuItem icon={<Archive className="size-4" />} label="Arquivar" onClick={() => archive.mutate()} />
          <MenuItem icon={<Trash2 className="size-4" />} label="Excluir" danger onClick={() => confirm('Excluir este card permanentemente?') && remove.mutate()} />
        </div>
      )}
      {panel === 'move' && (
        <div className="space-y-3">
          {destination}
          <Button variant="primary" className="w-full" disabled={!targetColumn || move.isPending} onClick={() => move.mutate()}>
            Mover
          </Button>
        </div>
      )}
      {panel === 'copy' && (
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-zinc-500">Título</span>
            <textarea className={inputClass} rows={2} value={copyTitle} onChange={(e) => setCopyTitle(e.target.value)} />
          </label>
          {card.checklist.length > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-accent-500" checked={keepChecklist} onChange={(e) => setKeepChecklist(e.target.checked)} />
              Manter checklist ({card.checklist.length} itens)
            </label>
          )}
          {destination}
          <Button variant="primary" className="w-full" disabled={!targetColumn || !copyTitle.trim() || copy.isPending} onClick={() => copy.mutate()}>
            Criar cópia
          </Button>
        </div>
      )}
      {panel === 'template' && (
        <div className="space-y-3">
          <p className="text-xs text-zinc-500">Salva título, descrição, prioridade, capa e checklist. Use em "Adicionar card → Templates" em qualquer coluna.</p>
          <input className={inputClass} value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Nome do template" />
          <Button variant="primary" className="w-full" disabled={!tplName.trim() || template.isPending} onClick={() => template.mutate()}>
            Salvar template
          </Button>
        </div>
      )}
      {(move.error || copy.error || template.error) && <p className="mt-2 text-xs text-red-500">{(move.error ?? copy.error ?? template.error)!.message}</p>}
    </Popover>
  );
}

type FeedItem = { kind: 'comment'; at: string; c: CardComment } | { kind: 'activity'; at: string; a: Activity & { text: string; times: number } };

const FIELD_TEXT: Record<string, string> = {
  title: 'o título',
  description: 'a descrição',
  priority: 'a prioridade',
  color: 'a capa',
  startDate: 'as datas',
  dueDate: 'as datas',
  checklist: 'o checklist',
  labelIds: 'as etiquetas',
  archived: 'o arquivamento',
  recurrence: 'a repetição',
};

/** Texto da atividade; para edições, diz o que mudou. */
function activityText(a: Activity) {
  if (a.action === 'card.updated' && Array.isArray(a.payload.fields)) {
    const parts = [...new Set((a.payload.fields as string[]).map((f) => FIELD_TEXT[f]).filter(Boolean))];
    if (parts.length) return `alterou ${parts.join(', ')}`;
  }
  const base = ACTION_TEXT[a.action] ?? a.action;
  if (typeof a.payload.toName === 'string') return `${base} ${a.payload.toName}`;
  if (a.action === 'card.created' && typeof a.payload.column === 'string') return `${base} ${a.payload.column}`;
  return base;
}

function authorLabel(author: string) {
  if (author.startsWith('automation:')) return `⚡ Automação “${author.slice(11)}”`;
  return author === 'user' ? 'Você' : author.replace(/^agent:/, '');
}

function CommentsPanel({ card }: { card: Card }) {
  const qc = useQueryClient();
  const [details, setDetails] = useState(true);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const comments = useQuery({ queryKey: ['card-comments', card.id], queryFn: () => api.cards.comments(card.id), refetchInterval: 10_000 });
  const activity = useQuery({ queryKey: ['card-activity', card.id], queryFn: () => api.cards.activity(card.id), enabled: details });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['card-comments', card.id] });
    qc.invalidateQueries({ queryKey: ['card-activity', card.id] });
  };
  const add = useMutation({
    mutationFn: () => api.cards.addComment(card.id, text.trim()),
    onSuccess: () => {
      setText('');
      setFocused(false);
      refresh();
    },
  });
  const edit = useMutation({ mutationFn: (v: { id: string; content: string }) => api.cards.editComment(v.id, v.content), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.cards.removeComment(id), onSuccess: refresh });

  // Agrupa atividades iguais e seguidas do mesmo autor (ex.: várias edições do checklist)
  const acts: (Activity & { text: string; times: number })[] = [];
  for (const a of activity.data ?? []) {
    if (a.action === 'card.commented') continue;
    const text = activityText(a);
    const prev = acts.at(-1);
    if (prev && prev.actor === a.actor && prev.text === text && new Date(prev.createdAt).getTime() - new Date(a.createdAt).getTime() < 10 * 60_000) prev.times++;
    else acts.push({ ...a, text, times: 1 });
  }
  const feed: FeedItem[] = [
    ...(comments.data ?? []).map((c) => ({ kind: 'comment' as const, at: c.createdAt, c })),
    ...(details ? acts.map((a) => ({ kind: 'activity' as const, at: a.createdAt, a })) : []),
  ].sort((x, y) => y.at.localeCompare(x.at));

  return (
    <aside className="space-y-4 rounded-b-xl border-t border-zinc-200 bg-zinc-50 p-4 sm:p-5 md:rounded-bl-none md:border-t-0 md:border-l dark:border-zinc-800 dark:bg-zinc-950/40">
      <div className="flex items-center gap-2">
        <MessageSquare className="size-5 text-zinc-500" />
        <h3 className="flex-1 font-semibold">Comentários e atividade</h3>
        <button className={btn} onClick={() => setDetails((v) => !v)}>
          {details ? 'Ocultar detalhes' : 'Mostrar detalhes'}
        </button>
      </div>
      <div className="space-y-2">
        <textarea
          value={text}
          onFocus={() => setFocused(true)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) add.mutate();
          }}
          rows={focused ? 3 : 1}
          placeholder="Escrever um comentário..."
          className={`${inputClass} resize-none`}
        />
        {focused && (
          <div className="flex gap-2">
            <Button variant="primary" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()}>
              Salvar
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setFocused(false);
                setText('');
              }}
            >
              Cancelar
            </Button>
          </div>
        )}
      </div>
      <ul className="space-y-3">
        {feed.map((item) =>
          item.kind === 'comment' ? (
            <li key={item.c.id} className="flex gap-2">
              <Avatar author={item.c.author} />
              <div className="min-w-0 flex-1">
                <div className="text-sm">
                  <strong>{authorLabel(item.c.author)}</strong> <time className="text-xs text-zinc-500">{new Date(item.c.createdAt).toLocaleString('pt-BR')}</time>
                </div>
                {editing === item.c.id ? (
                  <textarea
                    autoFocus
                    defaultValue={item.c.content}
                    className={`${inputClass} mt-1`}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== item.c.content) edit.mutate({ id: item.c.id, content: v });
                      setEditing(null);
                    }}
                  />
                ) : (
                  <div className="mt-1 rounded-lg bg-white px-3 py-2 text-sm whitespace-pre-wrap shadow-sm dark:bg-zinc-800">{item.c.content}</div>
                )}
                <div className="mt-0.5 flex gap-2 text-xs text-zinc-500">
                  <button className="hover:underline" onClick={() => setEditing(item.c.id)}>
                    Editar
                  </button>
                  <button className="hover:underline" onClick={() => confirm('Excluir este comentário?') && remove.mutate(item.c.id)}>
                    Excluir
                  </button>
                </div>
              </div>
            </li>
          ) : (
            <li key={item.a.id} className="flex gap-2 text-sm">
              <Avatar author={item.a.actor} />
              <div className="min-w-0 flex-1">
                <span>
                  <strong>{authorLabel(item.a.actor)}</strong> {item.a.text}
                  {item.a.times > 1 && <span className="text-zinc-500"> ({item.a.times}×)</span>}
                </span>
                <div className="text-xs text-zinc-500">{new Date(item.a.createdAt).toLocaleString('pt-BR')}</div>
              </div>
            </li>
          ),
        )}
        {feed.length === 0 && <li className="text-sm text-zinc-500">Nenhum comentário ainda.</li>}
      </ul>
    </aside>
  );
}

function Avatar({ author }: { author: string }) {
  const agent = author.startsWith('agent');
  const auto = author.startsWith('automation:');
  return (
    <span
      className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${auto ? 'bg-amber-500/20 text-amber-500' : agent ? 'bg-violet-500/20 text-violet-500' : 'bg-accent-500 text-white'}`}
      title={authorLabel(author)}
    >
      {auto ? '⚡' : agent ? '🤖' : 'EU'}
    </span>
  );
}
