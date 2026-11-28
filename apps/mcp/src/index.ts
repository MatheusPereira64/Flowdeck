#!/usr/bin/env node
/**
 * Servidor MCP (stdio) do Flowdeck. As ferramentas vêm de @kanban/core (as mesmas do Chat do app).
 * IMPORTANTE: em stdio, stdout é o canal do protocolo — logs só via stderr.
 */
import { agentTools, closeDb, getDb, splitToolImage } from '@kanban/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const ctx = { db: getDb(), actor: `agent:${process.env.KANBAN_AGENT_NAME ?? 'mcp'}` };
const server = new McpServer({ name: 'flowdeck', version: '0.2.0' });

for (const t of agentTools) {
  server.registerTool(
    t.name,
    { description: t.description, inputSchema: t.shape, annotations: t.destructive ? { destructiveHint: true } : undefined },
    async (args: Record<string, unknown>) => {
      try {
        const result = await t.run(args, ctx);
        const { data, image } = splitToolImage(result);
        const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = [
          { type: 'text', text: JSON.stringify(data, null, 2) },
        ];
        if (image) content.push({ type: 'image', data: image.base64, mimeType: image.mime });
        return { content };
      } catch (err) {
        return { isError: true, content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }] };
      }
    },
  );
}

await server.connect(new StdioServerTransport());
console.error(`[flowdeck-mcp] pronto com ${agentTools.length} ferramentas (actor=${ctx.actor})`);

const shutdown = async () => {
  await server.close();
  await closeDb();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
