import { getLlmSettings, type Db, type LlmProviderId } from '@kanban/core';

/**
 * Configuração efetiva das conexões de IA.
 * Precedência: o que foi salvo pela interface (Agentes → Conexões) > variáveis do .env > padrões.
 */
export type EffectiveProviders = {
  defaultProvider: LlmProviderId;
  anthropic: { apiKey?: string; model: string; keySource: 'app' | 'env' | null };
  ollama: { baseUrl: string; model: string };
  openai: { baseUrl: string; apiKey?: string; model: string; keySource: 'app' | 'env' | null };
};

export type LlmConfig =
  | { provider: 'anthropic'; apiKey: string; model: string }
  | { provider: 'openai-compatible'; id: 'ollama' | 'openai'; baseUrl: string; apiKey?: string; model: string };

export async function effectiveProviders(db: Db): Promise<EffectiveProviders> {
  const s = await getLlmSettings(db);
  const env = process.env;
  const anthropicKey = s.anthropic?.apiKey ?? env.ANTHROPIC_API_KEY ?? undefined;
  const openaiKey = s.openai?.apiKey ?? env.OPENAI_API_KEY ?? undefined;
  const envDefault = env.LLM_PROVIDER?.toLowerCase();
  const defaultProvider: LlmProviderId =
    s.defaultProvider ??
    (envDefault === 'anthropic' || envDefault === 'ollama' || envDefault === 'openai' ? envDefault : anthropicKey ? 'anthropic' : 'ollama');
  return {
    defaultProvider,
    anthropic: {
      apiKey: anthropicKey || undefined,
      model: s.anthropic?.model ?? env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
      keySource: s.anthropic?.apiKey ? 'app' : env.ANTHROPIC_API_KEY ? 'env' : null,
    },
    ollama: {
      baseUrl: (s.ollama?.baseUrl ?? env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434').replace(/\/$/, ''),
      model: s.ollama?.model ?? env.OLLAMA_MODEL ?? 'qwen2.5:7b',
    },
    openai: {
      baseUrl: (s.openai?.baseUrl ?? env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''),
      apiKey: openaiKey || undefined,
      model: s.openai?.model ?? env.OPENAI_MODEL ?? 'gpt-4o-mini',
      keySource: s.openai?.apiKey ? 'app' : env.OPENAI_API_KEY ? 'env' : null,
    },
  };
}

export function toLlmConfig(
  eff: EffectiveProviders,
  provider: LlmProviderId | null | undefined,
  model?: string | null,
): LlmConfig | { provider: 'none'; reason: string } {
  const p = provider ?? eff.defaultProvider;
  if (p === 'anthropic') {
    if (!eff.anthropic.apiKey) return { provider: 'none', reason: 'falta a API key da Anthropic (Agentes → Conexões de IA)' };
    return { provider: 'anthropic', apiKey: eff.anthropic.apiKey, model: model || eff.anthropic.model };
  }
  if (p === 'openai') {
    if (!eff.openai.apiKey && eff.openai.baseUrl.includes('api.openai.com')) {
      return { provider: 'none', reason: 'falta a API key da OpenAI (Agentes → Conexões de IA)' };
    }
    return { provider: 'openai-compatible', id: 'openai', baseUrl: eff.openai.baseUrl, apiKey: eff.openai.apiKey, model: model || eff.openai.model };
  }
  return { provider: 'openai-compatible', id: 'ollama', baseUrl: `${eff.ollama.baseUrl}/v1`, model: model || eff.ollama.model };
}

export const maskKey = (k?: string) => (k ? `${k.slice(0, 7)}…${k.slice(-4)}` : null);

/** Testa uma conexão de verdade (chamada mínima). Retorna modelos disponíveis quando possível. */
export async function testProvider(eff: EffectiveProviders, id: LlmProviderId): Promise<{ ok: boolean; message: string; models?: string[] }> {
  const timeout = AbortSignal.timeout(15_000);
  try {
    if (id === 'anthropic') {
      if (!eff.anthropic.apiKey) return { ok: false, message: 'Informe a API key.' };
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': eff.anthropic.apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: eff.anthropic.model, max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }),
        signal: timeout,
      });
      if (res.ok) return { ok: true, message: `Conectado! Modelo ${eff.anthropic.model} respondeu.` };
      const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (res.status === 401) return { ok: false, message: 'API key inválida.' };
      return { ok: false, message: `Erro ${res.status}: ${err?.error?.message ?? res.statusText}` };
    }
    if (id === 'ollama') {
      const res = await fetch(`${eff.ollama.baseUrl}/api/tags`, { signal: timeout });
      const data = (await res.json()) as { models?: { name: string }[] };
      const models = (data.models ?? []).map((m) => m.name);
      const has = models.some((m) => m === eff.ollama.model || m === `${eff.ollama.model}:latest`);
      if (!models.length) return { ok: false, message: 'Ollama está rodando, mas nenhum modelo foi baixado. Rode: ollama pull qwen2.5:7b', models };
      if (!has) return { ok: false, message: `Ollama ok, mas o modelo "${eff.ollama.model}" não está baixado. Escolha um da lista ou rode: ollama pull ${eff.ollama.model}`, models };
      return { ok: true, message: `Conectado! ${models.length} modelo(s) disponível(is).`, models };
    }
    const res = await fetch(`${eff.openai.baseUrl}/models`, {
      headers: eff.openai.apiKey ? { authorization: `Bearer ${eff.openai.apiKey}` } : {},
      signal: timeout,
    });
    if (!res.ok) return { ok: false, message: res.status === 401 ? 'API key inválida.' : `Erro ${res.status} ao listar modelos.` };
    const data = (await res.json()) as { data?: { id: string }[] };
    const models = (data.data ?? []).map((m) => m.id).sort();
    return { ok: true, message: 'Conectado!', models };
  } catch (err) {
    const target = id === 'ollama' ? eff.ollama.baseUrl : id === 'openai' ? eff.openai.baseUrl : 'api.anthropic.com';
    return {
      ok: false,
      message:
        id === 'ollama'
          ? `Não encontrei o Ollama em ${target}. Instale em ollama.com e deixe-o aberto.`
          : `Não foi possível conectar a ${target}: ${err instanceof Error ? err.message : err}`,
    };
  }
}
