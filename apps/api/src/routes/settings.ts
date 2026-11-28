import { getLlmSettings, llmProviderSchema, saveLlmSettings } from '@kanban/core';
import type { FastifyPluginAsync } from 'fastify';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { effectiveProviders, maskKey, testProvider } from '../agent/config.js';

const opts = { schema: { tags: ['settings'] } };

function repoRoot() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    dir = dirname(dir);
  }
  return resolve(process.cwd(), '../..');
}

export const settingsRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** Conexões de IA efetivas (chaves mascaradas — nunca devolve a chave). */
  app.get('/settings/llm', opts, async () => {
    const eff = await effectiveProviders(db);
    const saved = await getLlmSettings(db);
    return {
      defaultProvider: eff.defaultProvider,
      anthropic: { model: eff.anthropic.model, hasKey: !!eff.anthropic.apiKey, keyPreview: maskKey(eff.anthropic.apiKey), keySource: eff.anthropic.keySource },
      ollama: { baseUrl: eff.ollama.baseUrl, model: eff.ollama.model },
      openai: { baseUrl: eff.openai.baseUrl, model: eff.openai.model, hasKey: !!eff.openai.apiKey, keyPreview: maskKey(eff.openai.apiKey), keySource: eff.openai.keySource },
      configuredInApp: Object.keys(saved).length > 0,
    };
  });

  app.put('/settings/llm', opts, async (req) => {
    await saveLlmSettings(db, req.body as never);
    return { ok: true };
  });

  /** Testa uma conexão usando os valores do formulário (ainda não salvos) por cima dos atuais. */
  app.post('/settings/llm/test', opts, async (req) => {
    const body = z
      .object({
        provider: llmProviderSchema,
        apiKey: z.string().max(300).optional(),
        baseUrl: z.string().max(300).optional(),
        model: z.string().max(100).optional(),
      })
      .parse(req.body);
    const eff = await effectiveProviders(db);
    const p = eff[body.provider] as Record<string, unknown>;
    if (body.apiKey) p.apiKey = body.apiKey;
    if (body.baseUrl) p.baseUrl = body.baseUrl.replace(/\/$/, '');
    if (body.model) p.model = body.model;
    return testProvider(eff, body.provider);
  });

  /** Dados para conectar agentes externos (Claude Desktop / Claude Code) via MCP. */
  app.get('/settings/mcp', opts, async () => {
    const root = repoRoot();
    const serverPath = join(root, 'apps', 'mcp', 'dist', 'index.js');
    const databaseUrl = process.env.DATABASE_URL ?? 'postgres://kanban:kanban@localhost:5434/kanban';
    const desktopConfig = {
      mcpServers: {
        flowdeck: { command: 'node', args: [serverPath], env: { DATABASE_URL: databaseUrl, KANBAN_AGENT_NAME: 'claude' } },
      },
    };
    const quoted = serverPath.includes(' ') ? `"${serverPath}"` : serverPath;
    return {
      platform: process.platform,
      serverPath,
      built: existsSync(serverPath),
      buildCommand: 'pnpm --filter @kanban/mcp build',
      desktopConfig: JSON.stringify(desktopConfig, null, 2),
      desktopConfigPath:
        process.platform === 'win32'
          ? '%APPDATA%\\Claude\\claude_desktop_config.json'
          : process.platform === 'darwin'
            ? '~/Library/Application Support/Claude/claude_desktop_config.json'
            : '~/.config/Claude/claude_desktop_config.json',
      claudeCodeCommand: `claude mcp add flowdeck -e DATABASE_URL=${databaseUrl} -e KANBAN_AGENT_NAME=claude-code -- node ${quoted}`,
    };
  });
};
