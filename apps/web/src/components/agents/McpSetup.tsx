import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api';
import { CopyBlock } from './CopyBlock';

/** Passo a passo para conectar Claude Desktop / Claude Code ao Flowdeck via MCP. */
export function McpSetup() {
  const mcp = useQuery({ queryKey: ['mcp-info'], queryFn: api.settings.mcp });
  const [client, setClient] = useState<'desktop' | 'code'>('desktop');
  const m = mcp.data;
  if (!m) return <p className="text-sm text-zinc-500">Carregando...</p>;

  return (
    <div className="space-y-4 text-sm">
      <p className="text-zinc-500">
        Agentes externos conversam com o Flowdeck pelo <strong>MCP</strong> e usam as mesmas ferramentas do chat. As ações aparecem no histórico de cada quadro.
      </p>
      <div className="flex w-fit rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700">
        {(
          [
            ['desktop', 'Claude Desktop'],
            ['code', 'Claude Code'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} onClick={() => setClient(id)} className={`rounded-md px-3 py-1 ${client === id ? 'bg-zinc-200 font-medium dark:bg-zinc-800' : 'text-zinc-500'}`}>
            {label}
          </button>
        ))}
      </div>

      {!m.built && (
        <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-600 dark:text-amber-400">
          <AlertTriangle className="size-4 shrink-0" />
          <div className="space-y-2">
            O servidor MCP ainda não foi compilado. Rode na pasta do projeto:
            <CopyBlock code={m.buildCommand} label="PowerShell" />
          </div>
        </div>
      )}

      {client === 'desktop' ? (
        <ol className="list-decimal space-y-3 pl-5">
          <li>
            Abra o arquivo de configuração do Claude Desktop (em <em>Configurações → Desenvolvedor → Editar configuração</em>):
            <div className="mt-1 font-mono text-xs text-zinc-500">{m.desktopConfigPath}</div>
          </li>
          <li>
            Cole este conteúdo (se já houver outros servidores, adicione só o bloco <code>"flowdeck"</code> dentro de <code>mcpServers</code>):
            <div className="mt-2">
              <CopyBlock code={m.desktopConfig} label="claude_desktop_config.json" />
            </div>
          </li>
          <li>Feche o Claude Desktop pela bandeja do sistema e abra de novo. O Flowdeck aparece no menu de ferramentas 🔨.</li>
          <li>Teste perguntando: <em>"Quais são meus prazos desta semana no Flowdeck?"</em></li>
        </ol>
      ) : (
        <ol className="list-decimal space-y-3 pl-5">
          <li>
            No terminal, rode:
            <div className="mt-2">
              <CopyBlock code={m.claudeCodeCommand} label="PowerShell / terminal" />
            </div>
          </li>
          <li>
            Confira com <code>claude mcp list</code> e, numa sessão, digite <code>/mcp</code> para ver as ferramentas.
          </li>
        </ol>
      )}
      <p className="text-xs text-zinc-500">O Postgres do Flowdeck (Docker) precisa estar rodando para os agentes externos funcionarem.</p>
    </div>
  );
}
