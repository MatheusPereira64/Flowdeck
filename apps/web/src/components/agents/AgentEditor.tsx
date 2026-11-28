import type { Agent, LlmProviderId } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, type AgentInput } from '../../lib/api';
import { Button, ColorPicker, inputClass, Modal } from '../ui';
import { PROVIDERS } from './ProviderSetup';

const EMOJIS = ['🧭', '🤖', '🗺️', '📅', '🧠', '✍️', '🎨', '🛠️', '📚', '💼', '🏃', '🌱'];

export const AGENT_TEMPLATES: (AgentInput & { hint: string })[] = [
  {
    name: 'Planejador',
    emoji: '🗺️',
    color: '#0ea5e9',
    description: 'Transforma objetivos em árvores de planos e cards',
    hint: 'Objetivos → etapas',
    instructions:
      'Quando eu descrever um objetivo, quebre em uma árvore de planos com 3 a 6 etapas e subetapas (use create_plan_tree com outline). Depois pergunte se quero criar cards para as etapas.',
    tools: ['list_boards', 'get_board', 'create_card', 'list_plan_trees', 'get_plan_tree', 'create_plan_tree', 'add_plan_node', 'update_plan_node'],
  },
  {
    name: 'Secretária da rotina',
    emoji: '📅',
    color: '#22c55e',
    description: 'Cuida de prazos, prioridades e da agenda da semana',
    hint: 'Prazos e agenda',
    instructions:
      'Ajude a organizar minha rotina: confirme prazos com data e hora, sugira prioridades e, quando eu pedir um resumo, liste os atrasados primeiro. Nunca exclua cards; arquive.',
    tools: ['list_boards', 'get_board', 'create_card', 'update_card', 'move_card', 'complete_card', 'toggle_checklist_item', 'search_cards', 'upcoming_deadlines', 'create_label'],
  },
  {
    name: 'Desenhista',
    emoji: '🎨',
    color: '#ec4899',
    description: 'Desenha fluxogramas e mapas mentais no canvas',
    hint: 'Fluxogramas e mapas',
    instructions: 'Quando eu explicar uma ideia ou processo, desenhe-o. Prefira draw_flowchart para processos e draw_mindmap para brainstorms. Use títulos curtos nas caixas.',
    tools: ['list_drawings', 'draw_flowchart', 'draw_mindmap', 'draw_shapes'],
  },
];

type Props = { agent: Agent | null; template?: AgentInput | null; open: boolean; onClose: () => void };

export function AgentEditor({ agent, template, open, onClose }: Props) {
  const qc = useQueryClient();
  const tools = useQuery({ queryKey: ['agent-tools'], queryFn: api.agents.tools });
  const [form, setForm] = useState<AgentInput>({ name: '' });

  useEffect(() => {
    if (!open) return;
    setForm(
      agent
        ? {
            name: agent.name,
            description: agent.description,
            color: agent.color,
            emoji: agent.emoji,
            provider: agent.provider,
            model: agent.model,
            instructions: agent.instructions,
            tools: agent.tools,
            isDefault: agent.isDefault,
            confirmMode: agent.confirmMode,
          }
        : { name: '', emoji: '🤖', color: '#6366f1', instructions: '', tools: [], provider: null, model: null, ...template },
    );
  }, [open, agent, template]);

  const groups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof tools.data>>();
    for (const t of tools.data ?? []) map.set(t.group, [...(map.get(t.group) ?? []), t]);
    return [...map];
  }, [tools.data]);

  const allTools = (form.tools ?? []).length === 0;
  const selected = new Set(form.tools ?? []);
  const toggleTool = (name: string) => {
    const base = allTools ? new Set((tools.data ?? []).map((t) => t.name)) : new Set(selected);
    if (base.has(name)) base.delete(name);
    else base.add(name);
    const list = [...base];
    // Todas marcadas = "todas" (lista vazia)
    setForm((f) => ({ ...f, tools: list.length === (tools.data ?? []).length ? [] : list }));
  };

  const done = () => {
    qc.invalidateQueries({ queryKey: ['agents'] });
    qc.invalidateQueries({ queryKey: ['chat-status'] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...form, name: form.name.trim(), model: form.model?.trim() || null };
      return agent ? api.agents.update(agent.id, payload) : api.agents.create(payload);
    },
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => api.agents.remove(agent!.id), onSuccess: done });

  const set = <K extends keyof AgentInput>(k: K, v: AgentInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal open={open} onClose={onClose} wide title={agent ? `Editar ${agent.name}` : 'Novo agente'}>
      <div className="grid gap-6 text-sm md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="grid size-14 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: `${form.color ?? '#6366f1'}33` }}>
              {form.emoji}
            </div>
            <div className="flex-1 space-y-1">
              <input className={inputClass} placeholder="Nome do agente" value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={60} />
              <input className={inputClass} placeholder="Para que serve (opcional)" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => set('emoji', e)} className={`size-8 rounded-md text-lg ${form.emoji === e ? 'bg-accent-500/20 ring-2 ring-accent-500' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
                {e}
              </button>
            ))}
          </div>
          <ColorPicker value={form.color ?? null} onChange={(c) => c && set('color', c)} />

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium">Conexão</span>
              <select className={inputClass} value={form.provider ?? ''} onChange={(e) => set('provider', (e.target.value || null) as LlmProviderId | null)}>
                <option value="">Padrão do app</option>
                {(Object.keys(PROVIDERS) as LlmProviderId[]).map((p) => (
                  <option key={p} value={p}>
                    {PROVIDERS[p].name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium">Modelo</span>
              <input className={inputClass} placeholder="padrão da conexão" value={form.model ?? ''} onChange={(e) => set('model', e.target.value)} />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium">Instruções (personalidade e regras)</span>
            <textarea
              className={inputClass}
              rows={6}
              value={form.instructions ?? ''}
              onChange={(e) => set('instructions', e.target.value)}
              placeholder={'Ex.: Responda sempre em tópicos curtos. Quando eu falar de estudos, crie cards no quadro "Estudos" com prazo para sexta.'}
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Pedir minha confirmação antes de</span>
            <select className={inputClass} value={form.confirmMode ?? 'destructive'} onChange={(e) => set('confirmMode', e.target.value as AgentInput['confirmMode'])}>
              <option value="destructive">Ações destrutivas, como excluir (recomendado)</option>
              <option value="writes">Qualquer alteração (criar, mover, editar...)</option>
              <option value="never">Nunca — o agente age direto</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-accent-500" checked={!!form.isDefault} onChange={(e) => set('isDefault', e.target.checked)} />
            Agente padrão das novas conversas
          </label>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-medium">O que este agente pode fazer</span>
            <button type="button" className="text-xs text-accent-500 hover:underline" onClick={() => set('tools', [])}>
              Permitir tudo
            </button>
          </div>
          <div className="scrollbar-thin max-h-[52vh] space-y-3 overflow-y-auto pr-1">
            {groups.map(([group, list]) => (
              <fieldset key={group} className="rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                <legend className="px-1 text-xs font-semibold text-zinc-500">{group}</legend>
                {list.map((t) => (
                  <label key={t.name} className="flex items-start gap-2 rounded px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/50" title={t.description}>
                    <input type="checkbox" className="mt-0.5 size-4 accent-accent-500" checked={allTools || selected.has(t.name)} onChange={() => toggleTool(t.name)} />
                    <span className="flex-1">{t.label}</span>
                    {t.destructive && <ShieldAlert className="size-3.5 text-red-500" aria-label="Ação destrutiva" />}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </div>
      </div>
      {(save.error || remove.error) && <p className="mt-3 text-sm text-red-500">{(save.error ?? remove.error)!.message}</p>}
      <div className="mt-5 flex justify-between">
        {agent ? (
          <Button variant="danger" onClick={() => confirm(`Excluir o agente "${agent.name}"?`) && remove.mutate()}>
            Excluir
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} disabled={!form.name.trim() || save.isPending}>
            Salvar agente
          </Button>
        </div>
      </div>
    </Modal>
  );
}
