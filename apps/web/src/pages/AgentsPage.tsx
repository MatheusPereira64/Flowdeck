import type { Agent } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Cable, CalendarClock, GraduationCap, MessageSquare, Mic, Plus, Settings2, Star } from 'lucide-react';
import { RoutinesTab } from '../components/agents/RoutinesTab';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AGENT_TEMPLATES, AgentEditor } from '../components/agents/AgentEditor';
import { McpSetup } from '../components/agents/McpSetup';
import { PROVIDERS, ProviderSetup } from '../components/agents/ProviderSetup';
import { VoiceTest } from '../components/agents/VoiceTest';
import { useOnboarding } from '../components/Onboarding';
import { Button, PageHeader } from '../components/ui';
import { api, type AgentInput } from '../lib/api';

const TABS = [
  { id: 'agents', label: 'Meus agentes', icon: Bot },
  { id: 'routines', label: 'Rotinas', icon: CalendarClock },
  { id: 'connections', label: 'Conexões de IA', icon: Settings2 },
  { id: 'mcp', label: 'Agentes externos (MCP)', icon: Cable },
  { id: 'voice', label: 'Voz', icon: Mic },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function AgentsPage() {
  const [params, setParams] = useSearchParams();
  const tab: TabId = TABS.some((t) => t.id === params.get('tab')) ? (params.get('tab') as TabId) : 'agents';
  const onboarding = useOnboarding();

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Agentes"
        subtitle="Configure quem trabalha com você: modelos de IA, personalidade, permissões e integrações"
        actions={
          <Button onClick={onboarding.open}>
            <GraduationCap className="size-4" /> Abrir tutorial
          </Button>
        }
      />
      <nav className="scrollbar-thin flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 px-3 md:px-6 dark:border-zinc-800" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setParams(id === 'agents' ? {} : { tab: id }, { replace: true })}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${
              tab === id ? 'border-accent-500 font-medium' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </nav>
      <div className="flex-1 overflow-y-auto p-3 md:p-6">
        <div className="mx-auto max-w-4xl">
          {tab === 'agents' && <AgentsList />}
          {tab === 'routines' && <RoutinesTab />}
          {tab === 'connections' && <ProviderSetup />}
          {tab === 'mcp' && <McpSetup />}
          {tab === 'voice' && <VoiceTest />}
        </div>
      </div>
    </div>
  );
}

function AgentsList() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const agents = useQuery({ queryKey: ['agents'], queryFn: api.agents.list });
  const llm = useQuery({ queryKey: ['llm-settings'], queryFn: api.settings.llm });
  const [editing, setEditing] = useState<{ agent: Agent | null; template: AgentInput | null } | null>(null);

  const chatWith = useMutation({
    mutationFn: (agentId: string) => api.chat.create(agentId),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      navigate(`/chat/${c.id}`);
    },
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {agents.data?.map((a) => {
          const provider = a.provider ?? llm.data?.defaultProvider;
          return (
            <div key={a.id} className="group rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start gap-3">
                <div className="grid size-12 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: `${a.color}33` }}>
                  {a.emoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span className="truncate">{a.name}</span>
                    {a.isDefault && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Padrão" />}
                  </div>
                  <p className="line-clamp-2 text-sm text-zinc-500">{a.description || 'Sem descrição'}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                      {provider ? PROVIDERS[provider].emoji : ''} {a.provider ? PROVIDERS[a.provider].name : 'Conexão padrão'}
                      {a.model ? ` · ${a.model}` : ''}
                    </span>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{a.tools.length ? `${a.tools.length} ferramentas` : 'Todas as ferramentas'}</span>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setEditing({ agent: a, template: null })}>
                  Configurar
                </Button>
                <Button onClick={() => chatWith.mutate(a.id)}>
                  <MessageSquare className="size-4" /> Conversar
                </Button>
              </div>
            </div>
          );
        })}
        <button
          onClick={() => setEditing({ agent: null, template: null })}
          className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 text-sm text-zinc-500 hover:border-accent-500 hover:text-accent-500 dark:border-zinc-700"
        >
          <Plus className="size-6" /> Novo agente
        </button>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Comece por um modelo</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {AGENT_TEMPLATES.map(({ hint, ...t }) => (
            <button
              key={t.name}
              onClick={() => setEditing({ agent: null, template: t })}
              className="rounded-xl border border-zinc-200 p-3 text-left hover:border-accent-500/50 hover:bg-accent-500/5 dark:border-zinc-800"
            >
              <div className="text-xl">{t.emoji}</div>
              <div className="mt-1 font-medium">{t.name}</div>
              <div className="text-xs text-zinc-500">{hint}</div>
            </button>
          ))}
        </div>
      </section>

      <AgentEditor open={!!editing} agent={editing?.agent ?? null} template={editing?.template} onClose={() => setEditing(null)} />
    </div>
  );
}
