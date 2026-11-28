import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bot, CalendarDays, Check, FileText, GitBranch, KanbanSquare, MessageSquare, PenTool, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { AGENT_TEMPLATES } from './agents/AgentEditor';
import { McpSetup } from './agents/McpSetup';
import { ProviderSetup } from './agents/ProviderSetup';
import { VoiceTest } from './agents/VoiceTest';
import { LogoMark } from './Logo';
import { Button } from './ui';

const DONE_KEY = 'flowdeck:onboarding-done';
const Ctx = createContext<{ open: () => void } | null>(null);
export const useOnboarding = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useOnboarding fora do OnboardingProvider');
  return c;
};

function isDone() {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return true;
  }
}

/** Tutorial de boas-vindas: abre sozinho na primeira execução e pode ser reaberto em Agentes. */
export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!isDone()) setVisible(true);
  }, []);
  const finish = useCallback(() => {
    try {
      localStorage.setItem(DONE_KEY, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
  }, []);
  const value = useMemo(() => ({ open: () => setVisible(true) }), []);
  return (
    <Ctx.Provider value={value}>
      {children}
      {visible && <Wizard onFinish={finish} />}
    </Ctx.Provider>
  );
}

const STEPS = ['Boas-vindas', 'Conectar IA', 'Seu agente', 'Voz', 'Agentes externos', 'Pronto'] as const;

function Wizard({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onFinish();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFinish]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Tutorial" className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <LogoMark size={26} />
          <ol className="flex flex-1 items-center gap-1.5">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-1.5">
                <button
                  onClick={() => setStep(i)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
                    i === step ? 'bg-accent-500 font-medium text-white' : i < step ? 'text-accent-500' : 'text-zinc-400'
                  }`}
                >
                  {i < step ? <Check className="size-3" /> : <span>{i + 1}</span>}
                  <span className="hidden md:inline">{s}</span>
                </button>
              </li>
            ))}
          </ol>
          <button onClick={onFinish} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Fechar tutorial">
            <X className="size-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-5">
          {step === 0 && <Welcome />}
          {step === 1 && (
            <StepIntro title="Conecte uma IA" text="Escolha qual modelo vai dar vida aos seus agentes. Você pode trocar depois em Agentes → Conexões de IA.">
              <ProviderSetup compact />
            </StepIntro>
          )}
          {step === 2 && <AgentStep />}
          {step === 3 && (
            <StepIntro title="Fale com seus agentes" text="Teste o microfone. No chat, é só falar o que está pensando.">
              <VoiceTest />
            </StepIntro>
          )}
          {step === 4 && (
            <StepIntro title="Agentes externos (opcional)" text="Use o Flowdeck também de dentro do Claude Desktop ou do Claude Code.">
              <McpSetup />
            </StepIntro>
          )}
          {step === 5 && <Finish onFinish={onFinish} />}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <Button variant="ghost" onClick={onFinish}>
            Pular tutorial
          </Button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="size-4" /> Voltar
              </Button>
            )}
            {!last ? (
              <Button variant="primary" onClick={() => setStep((s) => s + 1)}>
                {step === 0 ? 'Começar' : 'Próximo'} <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button variant="primary" onClick={onFinish}>
                Concluir
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StepIntro({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-zinc-500">{text}</p>
      </div>
      {children}
    </div>
  );
}

function Welcome() {
  const features = [
    { icon: KanbanSquare, title: 'Quadros', text: 'Kanban, lista e calendário com prazos, tags e capas' },
    { icon: MessageSquare, title: 'Chat com voz', text: 'Descreva o que pensa e o agente organiza' },
    { icon: GitBranch, title: 'Árvores de planos', text: 'Quebre objetivos em etapas ligadas a cards' },
    { icon: PenTool, title: 'Desenhos', text: 'Quadro branco onde o agente também desenha' },
    { icon: CalendarDays, title: 'Agenda', text: 'Todos os prazos num só lugar' },
    { icon: FileText, title: 'Documentos', text: 'Projetos, esboços e notas em Markdown' },
    { icon: Bot, title: 'Seus agentes', text: 'Personalidades, modelos e permissões' },
  ];
  return (
    <div className="space-y-5 text-center">
      <div className="flex justify-center">
        <LogoMark size={64} />
      </div>
      <div>
        <h2 className="text-2xl font-semibold">Bem-vindo ao Flowdeck</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-zinc-500">
          Seu espaço local para organizar rotina, projetos e ideias — com agentes de IA que trabalham junto com você. Em poucos passos vamos deixar tudo pronto.
        </p>
      </div>
      <div className="grid gap-3 text-left sm:grid-cols-4">
        {features.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
            <Icon className="size-5 text-accent-500" />
            <div className="mt-1.5 text-sm font-medium">{title}</div>
            <div className="text-xs text-zinc-500">{text}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AgentStep() {
  const qc = useQueryClient();
  const agents = useQuery({ queryKey: ['agents'], queryFn: api.agents.list });
  const create = useMutation({
    mutationFn: (i: number) => {
      const { hint: _h, ...t } = AGENT_TEMPLATES[i]!;
      return api.agents.create(t);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['agents'] }),
  });
  const existing = new Set(agents.data?.map((a) => a.name));
  return (
    <StepIntro
      title="Seu primeiro agente"
      text="Você já tem o Assistente Flowdeck, que pode tudo. Adicione especialistas com um clique — dá para ajustar instruções e permissões depois em Agentes."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {AGENT_TEMPLATES.map((t, i) => {
          const added = existing.has(t.name);
          return (
            <div key={t.name} className="flex flex-col rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-800">
              <div className="text-2xl">{t.emoji}</div>
              <div className="mt-1 font-medium">{t.name}</div>
              <p className="flex-1 text-xs text-zinc-500">{t.description}</p>
              <Button className="mt-3" variant={added ? 'ghost' : 'outline'} disabled={added || create.isPending} onClick={() => create.mutate(i)}>
                {added ? (
                  <>
                    <Check className="size-4 text-emerald-500" /> Adicionado
                  </>
                ) : (
                  'Adicionar'
                )}
              </Button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {agents.data?.map((a) => (
          <span key={a.id} className="rounded-full bg-zinc-100 px-2 py-1 dark:bg-zinc-800">
            {a.emoji} {a.name}
          </span>
        ))}
      </div>
    </StepIntro>
  );
}

function Finish({ onFinish }: { onFinish: () => void }) {
  const navigate = useNavigate();
  const status = useQuery({ queryKey: ['chat-status'], queryFn: () => api.chat.status() });
  const go = (to: string) => {
    onFinish();
    navigate(to);
  };
  return (
    <div className="space-y-5 text-center">
      <div className="text-5xl">🎉</div>
      <div>
        <h2 className="text-2xl font-semibold">Tudo pronto!</h2>
        <p className="text-sm text-zinc-500">
          {status.data?.configured
            ? `Seus agentes estão usando ${status.data.provider} · ${status.data.model}.`
            : 'A IA ainda não está conectada — você pode terminar isso depois em Agentes → Conexões de IA.'}
        </p>
      </div>
      <div className="mx-auto grid max-w-md gap-2 sm:grid-cols-2">
        <Button variant="primary" onClick={() => go('/chat')}>
          <MessageSquare className="size-4" /> Conversar com um agente
        </Button>
        <Button onClick={() => go('/boards?new=1')}>
          <KanbanSquare className="size-4" /> Criar meu primeiro quadro
        </Button>
      </div>
      <p className="text-xs text-zinc-500">Dica: o tutorial fica em Agentes → Abrir tutorial.</p>
    </div>
  );
}
