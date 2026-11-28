# Flowdeck

Kanban **local** para organizar rotina, projetos e deveres pessoais, feito para ser operado **por você e pelos seus agentes de IA**.

- **Quadros** com colunas (status) e cards arrastáveis, prazos, prioridade, etiquetas, checklist, capa colorida e limite WIP
- **3 visualizações por quadro**: Quadro (Kanban), **Lista** (tabela agrupada por status com edição inline) e **Calendário** (cronograma mensal: arraste para reagendar)
- **Estilo Trello**: fundo por quadro (gradientes, cores ou imagem), capa nos cards e etiquetas coloridas
- **Tela do card completa**: status, concluir, etiquetas, datas, prioridade, descrição em Markdown, checklist com progresso, comentários e histórico; menu ⋯ com Mover/Copiar (inclusive entre quadros), Criar template, Compartilhar link, Arquivar e Excluir
- **Responsivo**: celular (navegação inferior + gaveta), tablet e desktop; arrastar cards no toque segurando o card
- **Chat com agente** (com **voz**): descreva o que está pensando e o agente cria/move cards, monta árvores de planos e desenha no canvas
- **Agentes configuráveis**: perfis com personalidade, modelo e permissões; conexões de IA (Anthropic/Ollama/OpenAI) configuradas pela interface com teste de conexão
- **Tutorial de boas-vindas** que ensina a configurar tudo (reabra em Agentes → Abrir tutorial)
- **Documentos**: projetos, esboços e anotações em Markdown com pré-visualização, tags, fixar e vínculo com quadros
- **Aparência**: tema claro/escuro/sistema, cor de destaque, densidade e fundo padrão
- **Agenda** com os prazos de todos os quadros (atrasados, hoje, próximos dias)
- **Desenhos**: quadro branco com [Excalidraw](https://github.com/excalidraw/excalidraw) e salvamento automático
- **Árvores de planos**: mapas de objetivos → etapas ([React Flow](https://reactflow.dev)), com status, notas, layout automático e vínculo com cards
- **Servidor MCP** com 31 ferramentas, para Claude Desktop, Claude Code e outros clientes MCP consultarem e alterarem o Kanban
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

A API, o MCP e o Chat usam **a mesma camada de serviços e as mesmas ferramentas de agente** (`packages/core`), então as regras de negócio (posição dos cards, conclusão automática, validação, histórico) valem igualmente para você e para os agentes.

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

| Quadros | Cards | Árvores de planos | Desenhos |
| --- | --- | --- | --- |
| `list_boards` | `create_card` | `list_plan_trees` | `list_drawings` |
| `get_board` | `update_card` | `get_plan_tree` | `draw_flowchart` |
| `create_board` | `move_card` | `create_plan_tree` (com `outline`) | `draw_mindmap` |
| `update_board` (cor/fundo) | `complete_card` | `add_plan_node` | `draw_shapes` |
| `create_column` | `toggle_checklist_item` | `update_plan_node` | |
| `create_label` | `delete_card` | | |
| `recent_activity` | `search_cards` | | |
| | `upcoming_deadlines` | | |
| | `get_card`, `comment_card`, `duplicate_card` | | |

Documentos: `list_documents`, `read_document`, `create_document`, `update_document` (com `append`).

Quadros e colunas podem ser referenciados **por nome**, sem diferenciar maiúsculas de minúsculas (ex.: `board: "rotina pessoal"`, `column: "Fazendo"`), o que facilita para os agentes.

Exemplos do que pedir ao agente:
- "Quais são meus prazos desta semana?"
- "Crie um card 'Renovar CNH' no quadro Rotina pessoal com prazo dia 15, prioridade alta"
- "Monte uma árvore de planos para eu aprender agentes de IA, com 3 etapas e subetapas"

## Chat com agente (texto e voz)

A aba **Chat** conversa com um LLM que usa as mesmas ferramentas do MCP.

**Jeito mais fácil:** abra **Agentes → Conexões de IA**, escolha o provedor, clique em **Testar conexão** e **Salvar**. O tutorial inicial faz isso com você. As chaves ficam no seu banco local e nunca são exibidas de volta.

Em **Agentes → Meus agentes** você cria perfis (ex.: Planejador, Secretária da rotina, Desenhista) com instruções próprias, modelo e quais ferramentas cada um pode usar; no chat, escolha o agente no topo da conversa.

Também dá para configurar pelo `.env` (a interface tem prioridade sobre ele):

**Opção A — Anthropic (mais confiável para encadear ações)**
```env
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-5-5
```

**Opção B — Ollama local (grátis, offline)**
1. Instale em https://ollama.com e baixe um modelo com suporte a ferramentas: `ollama pull qwen2.5:7b`
2. No `.env`:
```env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen2.5:7b
```

O cabeçalho do chat mostra o provedor ativo; se algo estiver faltando, aparece um aviso com o motivo.

**Voz**: clique no microfone e fale. O ditado usa a Web Speech API do **Chrome/Edge** (pt-BR); com "Enviar ao parar de falar" ligado, a mensagem vai sozinha. "Ler respostas em voz alta" usa a síntese de voz do navegador.

Cada ação do agente aparece como um chip na resposta (clique para abrir o card/árvore/desenho) e fica registrada no histórico do quadro como `agent:chat`.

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

- [x] Comando por voz e chat com agente (Anthropic / Ollama / OpenAI)
- [x] Ferramentas de desenho para o agente (fluxograma, mapa mental, formas)
- [ ] Respostas do agente em streaming (SSE)
- [ ] Ditado offline com Whisper local
- [ ] Atualização em tempo real via SSE (hoje a interface consulta a cada 5 s)
- [ ] Cards recorrentes (rotinas diárias/semanais)
- [ ] Testes automatizados (Vitest) e CI
