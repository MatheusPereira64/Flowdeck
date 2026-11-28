import type { AgentRoutine, RoutineSchedule } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, CheckCircle2, FileText, Loader2, MessageSquare, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type RoutineInput } from '../../lib/api';
import { Button, EmptyState, inputClass, Modal } from '../ui';

const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEK_FULL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });

function relative(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour');
  return rtf.format(Math.round(diff / 86_400_000), 'day');
}

export function RoutinesTab() {
  const qc = useQueryClient();
  const routines = useQuery({ queryKey: ['routines'], queryFn: api.routines.list, refetchInterval: (q) => (q.state.data?.some((r) => r.lastStatus === 'running') ? 3000 : 30_000) });
  const templates = useQuery({ queryKey: ['routine-templates'], queryFn: api.routines.templates });
  const agents = useQuery({ queryKey: ['agents'], queryFn: api.agents.list });
  const [editing, setEditing] = useState<{ routine: AgentRoutine | null; draft: RoutineInput } | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['routines'] });
    qc.invalidateQueries({ queryKey: ['conversations'] });
    qc.invalidateQueries({ queryKey: ['documents'] });
  };
  const toggle = useMutation({ mutationFn: (r: AgentRoutine) => api.routines.update(r.id, { enabled: !r.enabled }), onSuccess: refresh });
  const run = useMutation({ mutationFn: (id: string) => api.routines.run(id), onSettled: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.routines.remove(id), onSuccess: refresh });
  const agentById = new Map(agents.data?.map((a) => [a.id, a]));

  return (
    <div className="space-y-6 text-sm">
      <p className="text-zinc-500">
        Rotinas são pedidos que um agente executa sozinho num horário — por exemplo, uma revisão semanal toda sexta. O resultado vira uma conversa e, se quiser, um documento.
        Elas rodam enquanto a API do Flowdeck estiver ligada; se o horário passar com o app desligado, a rotina roda ao abrir (até 3 dias depois).
      </p>

      {routines.data?.length === 0 && <EmptyState>Nenhuma rotina ainda. Comece por um modelo abaixo.</EmptyState>}
      <div className="space-y-3">
        {routines.data?.map((r) => {
          const agent = (r.agentId && agentById.get(r.agentId)) || agents.data?.find((a) => a.isDefault);
          const isRunning = r.lastStatus === 'running' || (run.isPending && run.variables === r.id);
          return (
            <div key={r.id} className={`rounded-xl border bg-white p-4 dark:bg-zinc-900 ${r.enabled ? 'border-zinc-200 dark:border-zinc-800' : 'border-dashed border-zinc-300 opacity-70 dark:border-zinc-700'}`}>
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl text-xl" style={{ background: `${agent?.color ?? '#6366f1'}33` }}>
                  {agent?.emoji ?? '🤖'}
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="font-semibold">{r.name}</div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    <span className="flex items-center gap-1">
                      <CalendarClock className="size-3.5" /> {r.scheduleText}
                    </span>
                    <span>{agent?.name}</span>
                    <span>{r.output === 'document' ? '→ Documento' : '→ Conversa'}</span>
                    {r.enabled && r.nextRunAt && <span>próxima: {relative(r.nextRunAt)}</span>}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-zinc-500">
                  {r.enabled ? 'Ativa' : 'Pausada'}
                  <input type="checkbox" role="switch" className="size-4 accent-accent-500" checked={r.enabled} onChange={() => toggle.mutate(r)} />
                </label>
              </div>

              {(r.lastRunAt || isRunning) && (
                <div
                  className={`mt-3 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                    isRunning ? 'bg-accent-500/10 text-accent-500' : r.lastStatus === 'error' ? 'bg-red-500/10 text-red-500' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isRunning ? <Loader2 className="size-3.5 animate-spin" /> : r.lastStatus === 'error' ? <AlertTriangle className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
                  <span className="min-w-0 flex-1 truncate">
                    {isRunning ? 'Executando agora...' : `Última execução ${relative(r.lastRunAt!)}${r.lastStatus === 'error' && r.lastMessage ? ` — ${r.lastMessage}` : ''}`}
                  </span>
                  {!isRunning && r.lastConversationId && (
                    <Link to={`/chat/${r.lastConversationId}`} className="flex items-center gap-1 underline">
                      <MessageSquare className="size-3.5" /> conversa
                    </Link>
                  )}
                  {!isRunning && r.lastDocumentId && r.lastStatus === 'ok' && (
                    <Link to={`/documents/${r.lastDocumentId}`} className="flex items-center gap-1 underline">
                      <FileText className="size-3.5" /> documento
                    </Link>
                  )}
                </div>
              )}

              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={() => confirm(`Excluir a rotina "${r.name}"?`) && remove.mutate(r.id)}>
                  <Trash2 className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setEditing({ routine: r, draft: { name: r.name, agentId: r.agentId, prompt: r.prompt, schedule: r.schedule, output: r.output, enabled: r.enabled } })
                  }
                >
                  <Pencil className="size-4" /> Editar
                </Button>
                <Button onClick={() => run.mutate(r.id)} disabled={isRunning}>
                  {isRunning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Executar agora
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-semibold">Modelos</h3>
          <Button
            onClick={() => setEditing({ routine: null, draft: { name: '', prompt: '', schedule: { freq: 'weekdays', time: '08:00' }, output: 'conversation' } })}
          >
            <Plus className="size-4" /> Rotina em branco
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {templates.data?.map((t) => (
            <button
              key={t.key}
              onClick={() => setEditing({ routine: null, draft: { name: t.name, prompt: t.prompt, schedule: t.schedule, output: t.output } })}
              className="rounded-xl border border-zinc-200 p-3 text-left hover:border-accent-500/50 hover:bg-accent-500/5 dark:border-zinc-800"
            >
              <div className="font-medium">{t.name}</div>
              <div className="mt-0.5 text-xs text-zinc-500">{t.scheduleText}</div>
              <div className="mt-2 line-clamp-3 text-xs text-zinc-500">{t.prompt}</div>
            </button>
          ))}
        </div>
      </section>

      <RoutineEditor state={editing} onClose={() => setEditing(null)} onSaved={refresh} />
    </div>
  );
}

function RoutineEditor({ state, onClose, onSaved }: { state: { routine: AgentRoutine | null; draft: RoutineInput } | null; onClose: () => void; onSaved: () => void }) {
  const agents = useQuery({ queryKey: ['agents'], queryFn: api.agents.list });
  const [form, setForm] = useState<RoutineInput | null>(null);
  useEffect(() => setForm(state?.draft ?? null), [state]);
  const save = useMutation({
    mutationFn: (f: RoutineInput) => (state?.routine ? api.routines.update(state.routine.id, f) : api.routines.create(f)),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  if (!form) return null;
  const sched = form.schedule;
  const setSched = (p: Partial<RoutineSchedule>) => setForm({ ...form, schedule: { ...sched, ...p } });
  const valid = form.name.trim() && form.prompt.trim() && (sched.freq !== 'weekly' || (sched.weekdays?.length ?? 0) > 0);

  return (
    <Modal open={!!state} onClose={onClose} wide title={state?.routine ? `Editar ${state.routine.name}` : 'Nova rotina'}>
      <div className="grid gap-5 text-sm md:grid-cols-2">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-medium">Nome</span>
            <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Agente</span>
            <select className={inputClass} value={form.agentId ?? ''} onChange={(e) => setForm({ ...form, agentId: e.target.value || null })}>
              <option value="">Agente padrão</option>
              {agents.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.emoji} {a.name}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2">
            <span className="font-medium">Quando</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['daily', 'Todo dia'],
                  ['weekdays', 'Dias úteis'],
                  ['weekly', 'Dias da semana'],
                ] as const
              ).map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSched({ freq: f, weekdays: f === 'weekly' ? (sched.weekdays?.length ? sched.weekdays : [5]) : undefined })}
                  className={`rounded-full border px-3 py-1 text-xs ${sched.freq === f ? 'border-accent-500 bg-accent-500/10 text-accent-500' : 'border-zinc-300 dark:border-zinc-700'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {sched.freq === 'weekly' && (
              <div className="flex gap-1">
                {WEEK.map((d, i) => {
                  const on = sched.weekdays?.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      title={WEEK_FULL[i]}
                      onClick={() => setSched({ weekdays: on ? sched.weekdays!.filter((x) => x !== i) : [...(sched.weekdays ?? []), i] })}
                      className={`size-8 rounded-full text-xs font-semibold ${on ? 'bg-accent-500 text-white' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            )}
            <label className="flex items-center gap-2">
              às
              <input type="time" className={`${inputClass.replace('w-full ', '')} w-28`} value={sched.time} onChange={(e) => setSched({ time: e.target.value || '08:00' })} />
            </label>
          </div>
          <div className="space-y-1">
            <span className="font-medium">Resultado</span>
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-accent-500" checked={form.output === 'document'} onChange={() => setForm({ ...form, output: 'document' })} />
              Salvar em Documentos (e na conversa)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-accent-500" checked={(form.output ?? 'conversation') === 'conversation'} onChange={() => setForm({ ...form, output: 'conversation' })} />
              Só a conversa
            </label>
          </div>
        </div>
        <label className="flex flex-col space-y-1">
          <span className="font-medium">O que o agente deve fazer</span>
          <textarea
            className={`${inputClass} min-h-64 flex-1 font-mono text-[13px]`}
            value={form.prompt}
            onChange={(e) => setForm({ ...form, prompt: e.target.value })}
            placeholder="Ex.: Toda segunda, liste o que vence na semana e crie um card 'Planejamento' com o resumo."
          />
          <span className="text-xs text-zinc-500">O agente usa as ferramentas que ele tem permissão (Agentes → Meus agentes).</span>
        </label>
      </div>
      {save.error && <p className="mt-3 text-sm text-red-500">{save.error.message}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate(form)}>
          Salvar rotina
        </Button>
      </div>
    </Modal>
  );
}
