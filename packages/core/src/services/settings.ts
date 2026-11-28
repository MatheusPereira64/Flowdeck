import { eq } from 'drizzle-orm';
import type { Db } from '../db.js';
import { appSettings, type LlmProviderId } from '../schema.js';
import { llmSettingsSchema } from '../validation.js';
import type { z } from 'zod';

export type LlmSettings = {
  defaultProvider?: LlmProviderId;
  anthropic?: { apiKey?: string; model?: string };
  ollama?: { baseUrl?: string; model?: string };
  openai?: { baseUrl?: string; apiKey?: string; model?: string };
};

const LLM_KEY = 'llm';

export async function getSetting<T>(db: Db, key: string): Promise<T | null> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
  return (row?.value as T | undefined) ?? null;
}

export async function setSetting(db: Db, key: string, value: Record<string, unknown>) {
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Configurações de LLM salvas pela interface (sem fallback do .env). */
export async function getLlmSettings(db: Db): Promise<LlmSettings> {
  return (await getSetting<LlmSettings>(db, LLM_KEY)) ?? {};
}

/** Faz merge por provedor. `apiKey` omitido mantém a atual; '' remove. */
export async function saveLlmSettings(db: Db, input: z.input<typeof llmSettingsSchema>) {
  const patch = llmSettingsSchema.parse(input);
  const current = await getLlmSettings(db);
  const next: LlmSettings = { ...current };
  if (patch.defaultProvider) next.defaultProvider = patch.defaultProvider;
  for (const p of ['anthropic', 'ollama', 'openai'] as const) {
    const incoming = patch[p] as Record<string, string | undefined> | undefined;
    if (!incoming) continue;
    const merged: Record<string, string | undefined> = { ...(current[p] as Record<string, string | undefined> | undefined) };
    for (const [k, v] of Object.entries(incoming)) {
      if (v === undefined) continue;
      if (v === '') delete merged[k];
      else merged[k] = v;
    }
    (next as Record<string, unknown>)[p] = merged;
  }
  await setSetting(db, LLM_KEY, next as Record<string, unknown>);
  return next;
}
