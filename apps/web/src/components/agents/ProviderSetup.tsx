import type { LlmProviderId } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, KeyRound, Loader2, PlugZap, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, inputClass } from '../ui';

export const PROVIDERS: Record<LlmProviderId, { name: string; tagline: string; emoji: string; pros: string[]; link: { href: string; text: string } }> = {
  anthropic: {
    name: 'Anthropic (Claude)',
    tagline: 'Mais confiável para executar várias ações seguidas',
    emoji: '✳️',
    pros: ['Melhor em usar ferramentas', 'Precisa de API key (pago por uso)'],
    link: { href: 'https://console.anthropic.com/settings/keys', text: 'Criar API key' },
  },
  ollama: {
    name: 'Ollama (local)',
    tagline: 'Grátis e offline, roda no seu PC',
    emoji: '🦙',
    pros: ['Sem custo e privado', 'Usa CPU/GPU do seu PC; menos preciso'],
    link: { href: 'https://ollama.com/download', text: 'Baixar Ollama' },
  },
  openai: {
    name: 'OpenAI / compatível',
    tagline: 'OpenAI ou qualquer endpoint compatível',
    emoji: '⚪',
    pros: ['GPT, LM Studio, OpenRouter...', 'API key conforme o serviço'],
    link: { href: 'https://platform.openai.com/api-keys', text: 'Criar API key' },
  },
};

const MODEL_SUGGESTIONS: Record<LlmProviderId, string[]> = {
  anthropic: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
  ollama: ['qwen2.5:7b', 'qwen2.5:14b', 'llama3.1:8b', 'mistral-nemo'],
  openai: ['gpt-4o-mini', 'gpt-4o'],
};

type TestResult = { ok: boolean; message: string; models?: string[] } | null;

/** Escolha e configuração das conexões de IA (usado na página Agentes e no tutorial). */
export function ProviderSetup({ onSaved, compact }: { onSaved?: () => void; compact?: boolean }) {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['llm-settings'], queryFn: api.settings.llm });
  const [selected, setSelected] = useState<LlmProviderId>('ollama');
  const [isDefault, setIsDefault] = useState(true);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [result, setResult] = useState<TestResult>(null);

  // Carrega os valores atuais ao trocar de provedor
  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setApiKey('');
    setResult(null);
    setIsDefault(s.defaultProvider === selected);
    if (selected === 'anthropic') {
      setModel(s.anthropic.model);
      setBaseUrl('');
    } else if (selected === 'ollama') {
      setModel(s.ollama.model);
      setBaseUrl(s.ollama.baseUrl);
    } else {
      setModel(s.openai.model);
      setBaseUrl(s.openai.baseUrl);
    }
  }, [selected, settings.data]);

  useEffect(() => {
    if (settings.data) setSelected(settings.data.defaultProvider);
  }, [settings.data?.defaultProvider]); // eslint-disable-line react-hooks/exhaustive-deps

  const test = useMutation({
    mutationFn: () => api.settings.testLlm({ provider: selected, apiKey: apiKey || undefined, baseUrl: baseUrl || undefined, model: model || undefined }),
    onSuccess: setResult,
    onError: (e) => setResult({ ok: false, message: e.message }),
  });
  const save = useMutation({
    mutationFn: () =>
      api.settings.saveLlm({
        ...(isDefault ? { defaultProvider: selected } : {}),
        [selected]: {
          ...(model ? { model } : {}),
          ...(selected !== 'anthropic' && baseUrl ? { baseUrl } : {}),
          ...(selected !== 'ollama' && apiKey ? { apiKey } : {}),
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['llm-settings'] });
      qc.invalidateQueries({ queryKey: ['chat-status'] });
      setApiKey('');
      onSaved?.();
    },
  });

  const s = settings.data;
  const keyView = s && selected !== 'ollama' ? s[selected] : null;
  const p = PROVIDERS[selected];

  return (
    <div className="space-y-4 text-sm">
      <div className={`grid gap-3 ${compact ? 'grid-cols-3' : 'sm:grid-cols-3'}`}>
        {(Object.keys(PROVIDERS) as LlmProviderId[]).map((id) => {
          const meta = PROVIDERS[id];
          const active = id === selected;
          const ready = s && (id === 'ollama' ? true : s[id].hasKey);
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSelected(id)}
              className={`relative rounded-xl border-2 p-3 text-left transition ${active ? 'border-accent-500 bg-accent-500/5' : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'}`}
            >
              {s?.defaultProvider === id && <span className="absolute top-2 right-2 rounded-full bg-accent-500 px-1.5 text-[10px] font-semibold text-white">padrão</span>}
              <div className="text-xl">{meta.emoji}</div>
              <div className="mt-1 font-semibold">{meta.name}</div>
              <div className="text-xs text-zinc-500">{meta.tagline}</div>
              {!compact && (
                <ul className="mt-2 space-y-0.5 text-xs text-zinc-500">
                  {meta.pros.map((x) => (
                    <li key={x}>• {x}</li>
                  ))}
                </ul>
              )}
              {id !== 'ollama' && ready && <div className="mt-2 flex items-center gap-1 text-xs text-emerald-500"><KeyRound className="size-3" /> chave salva</div>}
            </button>
          );
        })}
      </div>

      <div className="space-y-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Configurar {p.name}</span>
          <a href={p.link.href} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-accent-500 hover:underline">
            {p.link.text} <ExternalLink className="size-3" />
          </a>
        </div>

        {selected === 'ollama' && (
          <ol className="list-decimal space-y-1 pl-5 text-xs text-zinc-500">
            <li>Instale o Ollama e deixe-o aberto (ícone na bandeja do Windows).</li>
            <li>
              No PowerShell, baixe um modelo com suporte a ferramentas: <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">ollama pull qwen2.5:7b</code>
            </li>
            <li>Clique em <strong>Testar conexão</strong>; os modelos baixados aparecem para escolher.</li>
          </ol>
        )}

        {selected !== 'ollama' && (
          <label className="block space-y-1">
            <span className="font-medium">API key</span>
            <input
              type="password"
              autoComplete="off"
              className={inputClass}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={keyView?.hasKey ? `Salva: ${keyView.keyPreview}${keyView.keySource === 'env' ? ' (do .env)' : ''} — deixe vazio para manter` : selected === 'anthropic' ? 'sk-ant-...' : 'sk-...'}
            />
            <span className="text-xs text-zinc-500">Fica salva só no seu banco local e nunca é exibida de volta.</span>
          </label>
        )}

        {selected !== 'anthropic' && (
          <label className="block space-y-1">
            <span className="font-medium">Endereço</span>
            <input className={inputClass} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          </label>
        )}

        <label className="block space-y-1">
          <span className="font-medium">Modelo</span>
          <input className={inputClass} list={`models-${selected}`} value={model} onChange={(e) => setModel(e.target.value)} />
          <datalist id={`models-${selected}`}>
            {[...new Set([...(result?.models ?? []), ...MODEL_SUGGESTIONS[selected]])].map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {result?.models && result.models.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {result.models.slice(0, 12).map((m) => (
                <button key={m} type="button" onClick={() => setModel(m)} className={`rounded-full border px-2 py-0.5 text-xs ${m === model ? 'border-accent-500 text-accent-500' : 'border-zinc-300 dark:border-zinc-700'}`}>
                  {m}
                </button>
              ))}
            </div>
          )}
        </label>

        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-accent-500" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          Usar como conexão padrão dos agentes
        </label>

        {result && (
          <div className={`flex items-start gap-2 rounded-lg p-2.5 text-sm ${result.ok ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/10 text-red-500'}`}>
            {result.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
            {result.message}
          </div>
        )}
        {save.error && <p className="text-red-500">{save.error.message}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" onClick={() => test.mutate()} disabled={test.isPending}>
            {test.isPending ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />} Testar conexão
          </Button>
          <Button type="button" variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isSuccess && !save.isPending ? <CheckCircle2 className="size-4" /> : null} Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}
