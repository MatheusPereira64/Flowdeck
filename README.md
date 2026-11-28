# Flowdeck

Kanban **local** para organizar rotina, projetos e deveres pessoais, feito para ser operado **por você e pelos seus agentes de IA**.

- **Quadros** com colunas e cards arrastáveis, prazos, prioridade, etiquetas, checklist, cores e limite WIP
- **Agenda** com os prazos de todos os quadros (atrasados, hoje, próximos dias)
- **Desenhos**: quadro branco com [Excalidraw](https://github.com/excalidraw/excalidraw) e salvamento automático
- **Árvores de planos**: mapas de objetivos → etapas ([React Flow](https://reactflow.dev)), com status, notas, layout automático e vínculo com cards
- **Servidor MCP** com 19 ferramentas, para Claude Desktop, Claude Code e outros clientes MCP consultarem e alterarem o Kanban
- **API REST** documentada em Swagger
- **Histórico** de ações, separando o que você fez do que cada agente fez

## Stack

| Camada | Tecnologia |
| --- | --- |
| Front | React 19, Vite, Tailwind CSS 4, TanStack Query, dnd-kit, Excalidraw, React Flow |
| API | Fastify 5, Swagger/OpenAPI |
| Agentes | `@modelcontextprotocol/sdk` (stdio) |
| Dados | PostgreSQL 16 (Docker), Drizzle ORM, Zod |
| Monorepo | pnpm workspaces, TypeScript |

```
apps/
  web/   → interface (Vite + React)      http://localhost:5173
  api/   → API REST (Fastify)            http://localhost:3333/docs
  mcp/   → servidor MCP para agentes (stdio)
packages/
  core/  → schema, migrations, validação e serviços (usado pela API e pelo MCP)
```

A API e o MCP usam **a mesma camada de serviços** (`packages/core`), então as regras de negócio (posição dos cards, conclusão automática, validação, histórico) valem igualmente para você e para os agentes.

## Requisitos

- Node.js 22+
- pnpm (`corepack enable` já ativa o pnpm)
- Docker Desktop

## Como rodar

```bash
cp .env.example .env        # no Windows (PowerShell): copy .env.example .env
pnpm install
pnpm bootstrap              # sobe o Postgres, aplica as migrations e compila o MCP
pnpm db:seed                # (opcional) quadro e árvore de exemplo
pnpm dev                    # API + web
```

Depois, abra http://localhost:5173.

O Postgres fica exposto na porta **5434** do host, para não conflitar com um Postgres que já esteja instalado. Os dados ficam no volume Docker `kanban_pgdata`.

### Scripts

| Script | O que faz |
| --- | --- |
| `pnpm dev` | API (watch) + front |
| `pnpm db:up` / `pnpm db:down` | sobe/derruba o Postgres |
| `pnpm db:generate` | gera migration após alterar `packages/core/src/schema.ts` |
| `pnpm db:migrate` | aplica as migrations |
| `pnpm typecheck` / `pnpm build` | checagem de tipos / build de todos os pacotes |

## Conectando seus agentes (MCP)

Compile o servidor com `pnpm --filter @kanban/mcp build` (o `pnpm bootstrap` já faz isso).

**Claude Desktop**: adicione ao `claude_desktop_config.json` (veja `mcp.example.json`):

```json
{
  "mcpServers": {
    "flowdeck": {
      "command": "node",
      "args": ["F:\\Kanban Local\\apps\\mcp\\dist\\index.js"],
      "env": {
        "DATABASE_URL": "postgres://kanban:kanban@localhost:5434/kanban",
        "KANBAN_AGENT_NAME": "claude"
      }
    }
  }
}
```

**Claude Code**:

```bash
claude mcp add flowdeck -e KANBAN_AGENT_NAME=claude-code -- node "F:\Kanban Local\apps\mcp\dist\index.js"
```

`KANBAN_AGENT_NAME` identifica o agente no histórico (`agent:claude`). O MCP acessa o banco direto, então basta o Postgres estar de pé. A interface reflete as mudanças dos agentes em até 5 segundos.

### Ferramentas

| Quadros | Cards | Árvores de planos |
| --- | --- | --- |
| `list_boards` | `create_card` | `list_plan_trees` |
| `get_board` | `update_card` | `get_plan_tree` |
| `create_board` | `move_card` | `create_plan_tree` |
| `create_column` | `complete_card` | `add_plan_node` |
| `create_label` | `toggle_checklist_item` | `update_plan_node` |
| `recent_activity` | `delete_card` | |
| | `search_cards` | |
| | `upcoming_deadlines` | |

Quadros e colunas podem ser referenciados **por nome**, sem diferenciar maiúsculas de minúsculas (ex.: `board: "rotina pessoal"`, `column: "Fazendo"`), o que facilita para os agentes.

Exemplos do que pedir ao agente:
- "Quais são meus prazos desta semana?"
- "Crie um card 'Renovar CNH' no quadro Rotina pessoal com prazo dia 15, prioridade alta"
- "Monte uma árvore de planos para eu aprender agentes de IA, com 3 etapas e subetapas"

## API REST

Documentação interativa em http://localhost:3333/docs.

Agentes que usam a REST podem se identificar no histórico com o header `X-Actor: agent:nome`.

```bash
curl http://localhost:3333/api/cards?overdue=true
curl -X POST http://localhost:3333/api/cards/<id>/move \
  -H "content-type: application/json" -H "x-actor: agent:script" \
  -d '{"columnId":"<coluna>","index":0}'
```

## Decisões de arquitetura

- **Ordenação com fractional indexing** (`position` double): mover um card altera só uma linha. Quando o espaço entre dois vizinhos se esgota, a coluna é renumerada automaticamente.
- **Coluna "concluído"** (`isDone`): ao entrar nela, o card recebe `completedAt`. A agenda e as buscas ignoram cards concluídos.
- **Cenas do Excalidraw e árvores em JSONB**: são lidas e gravadas inteiras pelo editor, então não vale normalizar.
- **Sem autenticação**: a API escuta apenas em `127.0.0.1`. Não exponha a porta na rede sem adicionar autenticação.

## Roadmap

- [ ] Comando por voz: Web Speech API → LLM com tool use → mesmas ferramentas do MCP
- [ ] Ferramenta `draw_on_canvas` para o agente desenhar formas e fluxogramas no Excalidraw
- [ ] Atualização em tempo real via SSE (hoje a interface consulta a cada 5 s)
- [ ] Cards recorrentes (rotinas diárias/semanais)
- [ ] Testes automatizados (Vitest) e CI
