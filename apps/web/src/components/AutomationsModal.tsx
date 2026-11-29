import type { AutomationAction, AutomationTrigger, BoardDetail } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Plus, Trash2, Wand2, X, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api, type AutomationWithRule } from '../lib/api';
import { Button, Modal, inputClass } from './ui';

type TriggerType = AutomationTrigger['type'];
type ActionType = AutomationAction['type'];

const TRIGGERS: { type: TriggerType; label: string; needs?: 'column' | 'label' | 'column?' }[] = [
  { type: 'card_moved', label: 'um card entrar na coluna', needs: 'column' },
  { type: 'card_created', label: 'um card for criado', needs: 'column?' },
  { type: 'card_completed', label: 'um card for concluído' },
  { type: 'checklist_completed', label: 'o checklist for todo marcado' },
  { type: 'label_added', label: 'a etiqueta for adicionada', needs: 'label' },
];

const ACTIONS: { type: ActionType; label: string; needs?: 'column' | 'label' | 'priority' | 'days' | 'text' }[] = [
  { type: 'check_checklist', label: 'Marcar todo o checklist' },
  { type: 'uncheck_checklist', label: 'Desmarcar o checklist' },
  { type: 'complete', label: 'Concluir o card' },
  { type: 'move_to_column', label: 'Mover para a coluna', needs: 'column' },
  { type: 'add_label', label: 'Adicionar etiqueta', needs: 'label' },
  { type: 'remove_label', label: 'Remover etiqueta', needs: 'label' },
  { type: 'set_priority', label: 'Definir prioridade', needs: 'priority' },
  { type: 'set_due', label: 'Prazo daqui a (dias)', needs: 'days' },
  { type: 'clear_due', label: 'Remover o prazo' },
  { type: 'add_comment', label: 'Comentar', needs: 'text' },
];

const PRIORITIES = [
  ['urgent', 'Urgente'],
  ['high', 'Alta'],
  ['medium', 'Média'],
  ['low', 'Baixa'],
  ['none', 'Sem prioridade'],
] as const;

type Draft = { type: string; columnId?: string; labelId?: string; priority?: string; days?: number; text?: string };

function toTrigger(d: Draft): AutomationTrigger | null {
  const def = TRIGGERS.find((t) => t.type === d.type)!;
  if (def.needs === 'column' && !d.columnId) return null;
  if (def.needs === 'label' && !d.labelId) return null;
  if (d.type === 'card_moved') return { type: 'card_moved', columnId: d.columnId! };
  if (d.type === 'card_created') return { type: 'card_created', columnId: d.columnId || null };
  if (d.type === 'label_added') return { type: 'label_added', labelId: d.labelId! };
  return { type: d.type as 'card_completed' | 'checklist_completed' };
}

function toAction(d: Draft): AutomationAction | null {
  switch (d.type) {
    case 'move_to_column':
      return d.columnId ? { type: d.type, columnId: d.columnId } : null;
    case 'add_label':
    case 'remove_label':
      return d.labelId ? { type: d.type, labelId: d.labelId } : null;
    case 'set_priority':
      return { type: d.type, priority: (d.priority ?? 'high') as 'high' };
    case 'set_due':
      return { type: d.type, days: Math.max(0, Math.min(365, d.days ?? 1)) };
    case 'add_comment':
      return d.text?.trim() ? { type: d.type, text: d.text.trim() } : null;
    default:
      return { type: d.type as 'complete' };
  }
}

const sel = `${inputClass} !w-auto min-w-0`;

function ParamFields({ needs, draft, set, board }: { needs?: string; draft: Draft; set: (p: Partial<Draft>) => void; board: BoardDetail }) {
  if (needs === 'column' || needs === 'column?')
    return (
      <select aria-label="Coluna" className={sel} value={draft.columnId ?? ''} onChange={(e) => set({ columnId: e.target.value })}>
        <option value="">{needs === 'column?' ? 'em qualquer coluna' : 'Escolha a coluna...'}</option>
        {board.columns.map((c) => (
          <option key={c.id} value={c.id}>
            {needs === 'column?' ? `em ${c.name}` : c.name}
            {c.isDone ? ' ✓' : ''}
          </option>
        ))}
      </select>
    );
  if (needs === 'label')
    return board.labels.length ? (
      <select aria-label="Etiqueta" className={sel} value={draft.labelId ?? ''} onChange={(e) => set({ labelId: e.target.value })}>
        <option value="">Escolha a etiqueta...</option>
        {board.labels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name || `Sem nome (${l.color})`}
          </option>
        ))}
      </select>
    ) : (
      <span className="text-xs text-amber-500">Crie etiquetas no quadro primeiro</span>
    );
  if (needs === 'priority')
    return (
      <select aria-label="Prioridade" className={sel} value={draft.priority ?? 'high'} onChange={(e) => set({ priority: e.target.value })}>
        {PRIORITIES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    );
  if (needs === 'days')
    return <input aria-label="Dias" type="number" min={0} max={365} className={`${inputClass} !w-20`} value={draft.days ?? 1} onChange={(e) => set({ days: Number(e.target.value) })} />;
  if (needs === 'text')
    return <input aria-label="Comentário" className={`${inputClass} min-w-0 flex-1`} placeholder="Texto do comentário" value={draft.text ?? ''} onChange={(e) => set({ text: e.target.value })} />;
  return null;
}

/** Sugestões prontas a partir das colunas do quadro. */
function presets(board: BoardDetail): { name: string; trigger: AutomationTrigger; actions: AutomationAction[] }[] {
  const done = board.columns.find((c) => c.isDone);
  const doing = board.columns.find((c) => !c.isDone && /andamento|fazendo|progresso|doing|progress/i.test(c.name)) ?? board.columns.filter((c) => !c.isDone)[1];
  const list: { name: string; trigger: AutomationTrigger; actions: AutomationAction[] }[] = [];
  if (done) list.push({ name: `Ao entrar em ${done.name}, marcar o checklist`, trigger: { type: 'card_moved', columnId: done.id }, actions: [{ type: 'check_checklist' }] });
  if (done) list.push({ name: 'Checklist completo conclui o card', trigger: { type: 'checklist_completed' }, actions: [{ type: 'complete' }] });
  if (doing) list.push({ name: `Ao entrar em ${doing.name}, prazo em 3 dias`, trigger: { type: 'card_moved', columnId: doing.id }, actions: [{ type: 'set_due', days: 3 }] });
  if (done) list.push({ name: 'Concluído perde o prazo e a prioridade', trigger: { type: 'card_completed' }, actions: [{ type: 'clear_due' }, { type: 'set_priority', priority: 'none' }] });
  return list;
}

const relFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function AutomationsModal({ open, board, onClose }: { open: boolean; board: BoardDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ['automations', board.id];
  const list = useQuery({ queryKey: key, queryFn: () => api.automations.list(board.id), enabled: open });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<Draft>({ type: 'card_moved' });
  const [actions, setActions] = useState<Draft[]>([{ type: 'check_checklist' }]);

  const reset = () => {
    setCreating(false);
    setName('');
    setTrigger({ type: 'card_moved' });
    setActions([{ type: 'check_checklist' }]);
    setError(null);
  };
  const create = useMutation({
    mutationFn: (a: { name?: string; trigger: AutomationTrigger; actions: AutomationAction[] }) => api.automations.create(board.id, a),
    onSuccess: () => {
      refresh();
      reset();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Erro ao salvar'),
  });
  const update = useMutation({ mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api.automations.update(id, { enabled }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.automations.remove(id), onSuccess: refresh });

  const t = toTrigger(trigger);
  const acts = actions.map(toAction);
  const valid = !!t && acts.every(Boolean);
  const suggestions = useMemo(() => {
    const existing = new Set((list.data ?? []).map((r) => JSON.stringify([r.trigger, r.actions])));
    return presets(board).filter((p) => !existing.has(JSON.stringify([p.trigger, p.actions])));
  }, [board, list.data]);

  return (
    <Modal
      open={open}
      wide
      onClose={() => {
        reset();
        onClose();
      }}
      title={
        <span className="flex items-center gap-2">
          <Zap className="size-4 text-amber-500" /> Automações de “{board.name}”
        </span>
      }
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
        <p className="text-sm text-zinc-500">
          Regras “quando → então” rodam sozinhas sempre que você ou um agente mexe nos cards deste quadro. As ações aparecem no histórico como <b>automação</b>.
        </p>

        {list.data && list.data.length > 0 && (
          <ul className="space-y-2">
            {list.data.map((r: AutomationWithRule) => (
              <li key={r.id} className={`flex items-start gap-3 rounded-lg border p-3 ${r.enabled ? 'border-zinc-200 dark:border-zinc-700' : 'border-dashed border-zinc-300 opacity-60 dark:border-zinc-700'}`}>
                <button
                  role="switch"
                  aria-checked={r.enabled}
                  aria-label={r.enabled ? 'Desativar' : 'Ativar'}
                  onClick={() => update.mutate({ id: r.id, enabled: !r.enabled })}
                  className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${r.enabled ? 'bg-accent-500' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                >
                  <span className={`size-4 rounded-full bg-white shadow transition-transform ${r.enabled ? 'translate-x-4' : ''}`} />
                </button>
                <div className="min-w-0 flex-1">
                  {r.name !== r.rule && <div className="text-sm font-medium">{r.name}</div>}
                  <div className={r.name !== r.rule ? 'text-xs text-zinc-500' : 'text-sm'}>{r.rule}</div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {r.runCount ? `Rodou ${r.runCount}× · última ${relFmt.format(new Date(r.lastRunAt!))}` : 'Ainda não rodou'}
                  </div>
                  {r.lastError && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-red-500">
                      <AlertTriangle className="size-3" /> {r.lastError}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => confirm('Excluir esta automação?') && remove.mutate(r.id)}
                  className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                  aria-label="Excluir automação"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {creating ? (
          <div className="space-y-3 rounded-lg border border-accent-500/40 bg-accent-500/5 p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">Quando</span>
              <select aria-label="Gatilho" className={sel} value={trigger.type} onChange={(e) => setTrigger({ type: e.target.value })}>
                {TRIGGERS.map((x) => (
                  <option key={x.type} value={x.type}>
                    {x.label}
                  </option>
                ))}
              </select>
              <ParamFields needs={TRIGGERS.find((x) => x.type === trigger.type)?.needs} draft={trigger} set={(p) => setTrigger((d) => ({ ...d, ...p }))} board={board} />
            </div>
            <div className="space-y-2">
              <span className="text-sm font-semibold">Então</span>
              {actions.map((a, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <ArrowRight className="size-4 shrink-0 text-zinc-400" />
                  <select
                    aria-label={`Ação ${i + 1}`}
                    className={sel}
                    value={a.type}
                    onChange={(e) => setActions((l) => l.map((x, j) => (j === i ? { type: e.target.value } : x)))}
                  >
                    {ACTIONS.map((x) => (
                      <option key={x.type} value={x.type}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                  <ParamFields
                    needs={ACTIONS.find((x) => x.type === a.type)?.needs}
                    draft={a}
                    set={(p) => setActions((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)))}
                    board={board}
                  />
                  {actions.length > 1 && (
                    <button onClick={() => setActions((l) => l.filter((_, j) => j !== i))} className="rounded p-1 text-zinc-400 hover:text-red-500" aria-label="Remover ação">
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              ))}
              {actions.length < 10 && (
                <button onClick={() => setActions((l) => [...l, { type: 'add_comment' }])} className="flex items-center gap-1 text-sm text-accent-500 hover:underline">
                  <Plus className="size-3.5" /> Mais uma ação
                </button>
              )}
            </div>
            <input className={inputClass} placeholder="Nome (opcional — gerado automaticamente)" value={name} onChange={(e) => setName(e.target.value)} />
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={reset}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={!valid || create.isPending}
                onClick={() => t && create.mutate({ name: name.trim() || undefined, trigger: t, actions: acts as AutomationAction[] })}
              >
                Salvar automação
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Nova automação
          </Button>
        )}

        {suggestions.length > 0 && !creating && (
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-zinc-500">
              <Wand2 className="size-4" /> Sugestões com um clique
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((p) => (
                <button
                  key={p.name}
                  onClick={() => create.mutate(p)}
                  className="rounded-lg border border-zinc-200 p-3 text-left text-sm hover:border-accent-500 hover:bg-accent-500/5 dark:border-zinc-700"
                >
                  <Zap className="mb-1 size-4 text-amber-500" />
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
