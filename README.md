<div align="center">

<img src="apps/web/public/favicon.svg" width="72" alt="Flowdeck" />

# Flowdeck

**Kanban local para rotina e projetos — operado por você e pelos seus agentes de IA.**

Quadros estilo Trello, lista, calendário, linha do tempo, painel de métricas, automações, documentos, árvores de planos e um quadro branco estilo Excalidraw.
Fale ou escreva o que está pensando e o agente cria cards, organiza prazos, monta planos e desenha por você.

[![CI](https://github.com/MatheusPereira64/Flowdeck/actions/workflows/ci.yml/badge.svg)](https://github.com/MatheusPereira64/Flowdeck/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_4-0EA5E9?logo=tailwindcss&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-000000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle_ORM-C5F74F?logo=drizzle&logoColor=black)
![MCP](https://img.shields.io/badge/Model_Context_Protocol-6366F1)

<br />

<img src="docs/screenshots/board-kanban.jpg" alt="Quadro Kanban com fundo em gradiente, etiquetas e capas coloridas" width="100%" />

<sub><i>Local-first Kanban + docs + whiteboard app with built-in AI agents (Anthropic, Ollama or OpenAI) and an MCP server — UI in Portuguese.</i></sub>

</div>

---

## Sumário

- [Destaques](#destaques)
- [Telas](#telas)
- [Arquitetura](#arquitetura)
- [Como rodar](#como-rodar)
- [Agentes de IA](#agentes-de-ia)
- [MCP: use o Flowdeck pelo Claude Desktop/Code](#mcp-use-o-flowdeck-pelo-claude-desktopcode)
- [API REST](#api-rest)
- [Decisões técnicas](#decisões-técnicas)
- [Roadmap](#roadmap)

## Destaques

| | |
| --- | --- |
| ☀️ **Meu dia** | Atrasados, hoje, em andamento e próximos 7 dias de todos os quadros, com concluir/adiar em um clique, "Planejar meu dia com o agente" e **lembretes** (aviso antes do prazo e resumo diário). |
| 🗂️ **Quadros** | Kanban com arrastar e soltar (colunas e cards), **Lista** com edição inline , **Calendário** e **Linha do tempo** (Gantt) para reagendar arrastando. Fundo por quadro, capas, etiquetas, prioridades, prazos, checklist e limite WIP. |
| 🃏 **Card completo** | Status, concluir, etiquetas, datas, **repetição** (diária, dias úteis, semanal, mensal), descrição em Markdown, checklist, comentários e histórico. Mover/copiar entre quadros, templates e link compartilhável. |
| 🤖 **Agentes de IA** | Chat com **voz** (pt-BR). **Rotinas agendadas** (ex.: revisão semanal toda sexta, salva em Documentos), respostas em **streaming** e **confirmação** antes de ações sensíveis. Perfis de agente com personalidade, modelo e **permissões por ferramenta**. Conexões Anthropic, Ollama (local) ou OpenAI configuradas pela interface. |
| 📄 **Documentos** | Projetos, esboços e notas em Markdown com pré-visualização, tags, fixar e vínculo com quadros. |
| 🌳 **Árvores de planos** | Objetivos → etapas com status, notas, layout automático e vínculo com cards. |
| ✏️ **Desenhos** | Quadro branco com Excalidraw, salvo automaticamente — e o agente também desenha (fluxogramas, mapas mentais, formas). |
| 🔌 **MCP** | 31 ferramentas para Claude Desktop, Claude Code e outros clientes MCP. |
| ⚡ **Tempo real** | O que o agente (ou o MCP) faz aparece na hora na tela, sem recarregar. |
| 📱 **Acesso pela rede** | Abra no celular pelo Wi-Fi de casa, protegido por senha. |
| 💾 **Backup** | Backups automáticos diários, exportação completa (com anexos) e em Markdown, restauração com um clique. |
| 📈 **Linha do tempo** | Gantt do quadro: arraste para mudar datas, veja dependências e conflitos. |
| 🔒 **Dependências e subtarefas** | "Bloqueado por" entre cards e itens de checklist que viram cards vinculados. |
| ⚡ **Automações** | Regras "quando → então" por quadro: ao mover para Concluído, marcar o checklist; ao adicionar "Urgente", subir a prioridade... |
| 📊 **Painel** | Ritmo semanal, gargalos por coluna, cards parados e progresso dos planos — com análise pela IA. |
| 📎 **Anexos** | Arraste, cole um print ou envie arquivos para cards e documentos. Imagem vira capa do card; o agente lê PDFs, textos e imagens. |
| 🔎 **Busca global** | **Ctrl+K** em qualquer tela: cards, documentos, quadros, planos, desenhos e conversas, com ações rápidas. |
| 🎨 **Personalização** | Tema claro/escuro, cor de destaque, densidade, tutorial de boas-vindas e layout **responsivo** (celular, tablet e desktop). |
| 🔒 **Local-first** | Seus dados ficam no seu PostgreSQL local. Chaves de API nunca voltam para o navegador. Funciona offline (com Ollama). |

## Telas

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/card-detail.jpg" alt="Detalhe do card" /><br /><sub><b>Card</b> — capa, etiquetas, datas, checklist, comentários e atividade (inclusive dos agentes)</sub></td>
    <td width="50%"><img src="docs/screenshots/chat.jpg" alt="Chat com agente" /><br /><sub><b>Chat com agente</b> — cada ação vira um chip clicável; ditado por voz em pt-BR</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/board-list.jpg" alt="Visão de lista" /><br /><sub><b>Lista</b> — agrupada por status, com edição inline de status, prioridade e prazo</sub></td>
    <td><img src="docs/screenshots/board-calendar.jpg" alt="Calendário" /><br /><sub><b>Calendário</b> — período início → prazo; arraste para reagendar</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/agents.jpg" alt="Agentes" /><br /><sub><b>Agentes</b> — perfis, conexões de IA, MCP e teste de voz</sub></td>
    <td><img src="docs/screenshots/documents.jpg" alt="Documentos" /><br /><sub><b>Documentos</b> — Markdown com pré-visualização e salvamento automático</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/plan-tree.jpg" alt="Árvore de planos" /><br /><sub><b>Árvores de planos</b> — objetivos em etapas, com layout automático</sub></td>
    <td><img src="docs/screenshots/drawing.jpg" alt="Desenho feito pelo agente" /><br /><sub><b>Desenhos</b> — fluxograma e mapa mental gerados pelo agente</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/board-light.jpg" alt="Tema claro" /><br /><sub><b>Tema claro</b> e fundos por quadro</sub></td>
    <td><img src="docs/screenshots/appearance.jpg" alt="Aparência" /><br /><sub><b>Aparência</b> — tema, cor de destaque, densidade e fundos</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/onboarding.jpg" alt="Tutorial" /><br /><sub><b>Tutorial de boas-vindas</b> — ensina a conectar a IA, criar agentes e usar voz</sub></td>
    <td><img src="docs/screenshots/mobile.jpg" alt="Celular" /><br /><sub><b>Celular</b> — navegação inferior, gaveta e card adaptado</sub></td>
  </tr>
</table>

## Arquitetura

```mermaid
flowchart LR
  subgraph Clientes
    WEB["apps/web<br/>React + Vite"]
    CD["Claude Desktop /<br/>Claude Code"]
  end
  subgraph Servidores
    API["apps/api<br/>Fastify + Swagger"]
    MCP["apps/mcp<br/>servidor MCP (stdio)"]
    AG["Agente do chat<br/>(loop de tool use)"]
  end
  CORE["packages/core<br/>schema · validação · serviços · ferramentas de agente"]
  DB[(PostgreSQL)]
  LLM["Anthropic / Ollama / OpenAI"]

  WEB -->|REST /api| API
  CD -->|MCP| MCP
  API --> AG
  AG <-->|tool use| LLM
  API --> CORE
  AG --> CORE
  MCP --> CORE
  CORE --> DB
```

A API, o MCP e o chat usam **a mesma camada de serviços e as mesmas ferramentas** (`packages/core`): regras como ordenação de cards, conclusão automática, validação e histórico valem igualmente para você e para os agentes.

```
apps/
  web/   interface (React 19, Vite, Tailwind 4, TanStack Query, dnd-kit, Excalidraw, React Flow)
  api/   API REST (Fastify 5) + agente do chat
  mcp/   servidor MCP para agentes externos
packages/
  core/  schema Drizzle, migrations, Zod, serviços e ferramentas de agente
docs/    capturas de tela e roadmap
```

## Como rodar

**Requisitos:** Node.js 22+, pnpm (`npm install -g pnpm@10`) e Docker Desktop.

```bash
git clone https://github.com/MatheusPereira64/Flowdeck.git
cd Flowdeck
cp .env.example .env          # Windows (PowerShell): copy .env.example .env
pnpm install
pnpm bootstrap                # sobe o Postgres (porta 5434), aplica migrations e compila o MCP
pnpm db:seed:demo             # opcional: os dados de demonstração das capturas
pnpm dev                      # API + web
```

Abra **http://localhost:5173** — o tutorial de boas-vindas guia o resto.

| Script | O que faz |
| --- | --- |
| `pnpm dev` | API (watch) + interface |
| `pnpm db:up` / `pnpm db:down` | sobe/derruba o Postgres (Docker) |
| `pnpm db:migrate` | aplica as migrations (rode após atualizar o projeto) |
| `pnpm db:generate` | gera migration após alterar `packages/core/src/schema.ts` |
| `pnpm db:seed` / `pnpm db:seed:demo` | dados de exemplo simples / completos |
| `pnpm typecheck` / `pnpm build` | checagem de tipos / build de todos os pacotes |
| `pnpm start` | versão otimizada: builda o front e a API serve tudo em **http://localhost:3333** |
| `pnpm test` | testes dos serviços, ferramentas dos agentes e API (Vitest, banco `kanban_test` criado sozinho) |
| `pnpm test:e2e` | testes de ponta a ponta no navegador (Playwright; rode antes `pnpm --filter @kanban/web build`) |
| `pnpm dev:lan` / `pnpm start:lan` | igual a `dev`/`start`, mas aceitando acesso de outros aparelhos da rede |

Para atualizar: `git pull`, `pnpm install` e reinicie o `pnpm dev` — a API aplica sozinha as migrations pendentes do banco ao iniciar (`AUTO_MIGRATE=false` desliga).

### Usar no celular (rede de casa)

1. No computador, abra **Dados → Acesso pela rede** e defina uma senha (sem senha, só o próprio computador acessa).
2. Inicie com `pnpm dev:lan` (ou `pnpm start:lan`). A página mostra os endereços, ex.: `http://192.168.0.10:5173`.
3. No celular, no mesmo Wi-Fi, abra o endereço e entre com a senha — a sessão dura 30 dias.

O Windows pode perguntar sobre o Firewall: permita em **redes privadas**. A conexão é HTTP, então use só na rede de casa (para acessar de fora, prefira uma VPN como Tailscale). Tentativas de login erradas são limitadas e dá para encerrar as sessões de todos os aparelhos.

## Agentes de IA

Configure em **Agentes → Conexões de IA** (ou no tutorial). Clique em **Testar conexão** e **Salvar**.

| Provedor | Quando usar | Como configurar |
| --- | --- | --- |
| **Anthropic (Claude)** | Mais confiável para encadear várias ações | API key em [console.anthropic.com](https://console.anthropic.com/settings/keys) |
| **Ollama (local)** | Grátis, privado e offline | Instale em [ollama.com](https://ollama.com) e rode `ollama pull qwen2.5:7b` |
| **OpenAI / compatível** | GPT, LM Studio, OpenRouter... | Endereço + API key |

Em **Meus agentes**, crie perfis (ex.: *Planejador*, *Secretária da rotina*, *Desenhista*) com instruções próprias, modelo e **quais ferramentas cada um pode usar**. No chat, escolha o agente no topo da conversa.

**Voz:** clique no microfone e fale — o ditado usa a Web Speech API do Chrome/Edge (pt-BR). "Ler respostas em voz alta" usa a síntese de voz do navegador.

> As chaves ficam no seu banco local e a API nunca as devolve (só uma versão mascarada). Também é possível configurar pelo `.env` — a interface tem prioridade.

## MCP: use o Flowdeck pelo Claude Desktop/Code

Em **Agentes → Agentes externos (MCP)** o app gera a configuração com o caminho certo do seu computador e um botão de copiar. Exemplo:

```json
{
  "mcpServers": {
    "flowdeck": {
      "command": "node",
      "args": ["C:\\caminho\\para\\Flowdeck\\apps\\mcp\\dist\\index.js"],
      "env": { "DATABASE_URL": "postgres://kanban:kanban@localhost:5434/kanban", "KANBAN_AGENT_NAME": "claude" }
    }
  }
}
```

Claude Code: `claude mcp add flowdeck -- node "<caminho>/apps/mcp/dist/index.js"`

<details>
<summary><b>Ferramentas disponíveis (43)</b></summary>

| Quadros | Cards | Árvores | Desenhos | Documentos |
| --- | --- | --- | --- | --- |
| `list_boards` | `create_card` | `list_plan_trees` | `list_drawings` | `list_documents` |
| `get_board` | `get_card` | `get_plan_tree` | `draw_flowchart` | `read_document` |
| `create_board` | `update_card` | `create_plan_tree` (com `outline`) | `draw_mindmap` | `create_document` |
| `update_board` (cor/fundo) | `move_card` (entre quadros) | `add_plan_node` | `draw_shapes` | `update_document` |
| `create_column` | `duplicate_card` | `update_plan_node` | | |
| `create_label` | `complete_card` | | | |
| `recent_activity` | `comment_card` | | | |
| | `toggle_checklist_item` | | | |
| | `search_cards`, `upcoming_deadlines` | | | |
| | `delete_card` (destrutiva) | | | |
| `global_search` | `read_attachment` (texto, PDF, imagem) | | | |
| `get_dashboard` | `add_dependency`, `remove_dependency` | | | |
| `create_backup` | `checklist_item_to_card` | | | |
| `list_automations`, `create_automation` | | | | |
| `update_automation`, `delete_automation` | | | | |

Quadros e colunas podem ser referenciados **por nome**. Cada ação fica no histórico com o autor (`agent:claude`, `agent:planejador`...).

</details>

## API REST

Documentação interativa (Swagger) em **http://localhost:3333/docs**. Integrações podem se identificar no histórico com o header `X-Actor: agent:nome`.

```bash
curl "http://localhost:3333/api/cards?overdue=true"
curl -X POST http://localhost:3333/api/cards/<id>/move \
  -H "content-type: application/json" -H "x-actor: agent:script" \
  -d '{"columnId":"<coluna>","index":0}'
```

## Decisões técnicas

- **Fractional indexing** (`position` double) para ordenar cards e colunas: mover altera uma linha; quando o espaço entre vizinhos acaba, a coluna é renumerada.
- **Uma camada de ferramentas para todos os agentes** (`packages/core/src/agent/tools.ts`): o MCP e o chat registram exatamente as mesmas funções, validadas com Zod e convertidas para JSON Schema.
- **Loop de tool use sem SDK**: chamadas HTTP diretas às APIs da Anthropic e compatíveis com OpenAI, com limite de passos e erros devolvidos ao modelo (em vez de derrubar a conversa).
- **Desenhos gerados no servidor**: o agente cria elementos mínimos do Excalidraw (caixas, setas ligadas, textos) que o editor completa ao abrir.
- **Cenas e árvores em JSONB**: lidas e gravadas inteiras pelo editor; não vale normalizar.
- **Sem autenticação por design**: a API escuta só em `127.0.0.1`. Não exponha a porta sem adicionar autenticação.

## Roadmap

As próximas etapas estão em [`docs/ROADMAP.md`](docs/ROADMAP.md): cards recorrentes, visão "Meu dia", lembretes, agente revisor semanal, streaming, busca global, automações, dashboard, backup e mais.

---

<div align="center">
<sub>Feito por <a href="https://github.com/MatheusPereira64">Matheus Pereira</a> · <a href="https://matheuspereira64.github.io/Portfolio/">Portfólio</a></sub>
</div>
