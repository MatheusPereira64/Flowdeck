# Roadmap do Flowdeck

Organizado em etapas. Cada etapa entrega valor sozinha; a ordem prioriza o uso diário (rotina) antes de relatórios e infraestrutura.

Legenda: ✅ pronto · 🚧 em andamento · ⏳ planejado

## Já entregue (v0.1 – v0.5)

- ✅ Quadros com Kanban, Lista e Calendário; card completo estilo Trello
- ✅ Chat com agentes (texto e voz), perfis de agente e permissões por ferramenta
- ✅ Documentos, árvores de planos e desenhos (o agente também desenha)
- ✅ Servidor MCP com 31 ferramentas
- ✅ Aparência personalizável, tutorial e layout responsivo
- ✅ Etapa 1 (v0.6): cards recorrentes, Meu dia e lembretes
- ✅ Etapa 2 (v0.7): rotinas agendadas, streaming e confirmação de ações

## Etapa 1 — Rotina ✅

Objetivo: o Flowdeck lembrar e repetir as coisas por você.

| Item | Descrição | Status |
| --- | --- | --- |
| Cards recorrentes | Repetir por dia, dias úteis, semana (dias escolhidos), mês ou intervalo. Ao concluir, cria a próxima ocorrência com o checklist zerado. Agentes podem definir recorrência. | ✅ |
| Visão "Meu dia" | Atrasados, hoje, em andamento e próximos dias de **todos** os quadros, com ações rápidas (concluir, adiar para amanhã) e "planejar meu dia com o agente". | ✅ |
| Lembretes | Notificações do navegador para prazos (no horário e com antecedência configurável) e um resumo diário. | ✅ |

## Etapa 2 — Agentes proativos ✅

| Item | Descrição |
| --- | --- |
| Rotinas de agente agendadas ✅ | Ex.: "Revisão semanal" toda sexta: resume o que avançou, aponta cards parados e sugere prioridades num documento. Modelos: Revisão semanal, Plano do dia, Faxina de atrasados. |
| Streaming ✅ | Resposta e ações aparecendo em tempo real no chat (SSE), para Anthropic e provedores compatíveis com OpenAI. |
| Confirmação de ações sensíveis ✅ | O agente propõe e você aprova com um clique. Por agente: só ações destrutivas (padrão), qualquer alteração ou nunca. |

## Etapa 3 — Encontrar e anexar ✅

| Item | Descrição |
| --- | --- |
| Busca global (Ctrl+K) ✅ | Cards (inclusive checklist), documentos (inclusive tags), quadros, etapas de árvores, desenhos e conversas + ações rápidas e "perguntar ao agente". |
| Anexos ✅ | Arquivos em cards e documentos (até 25 MB): arrastar, colar print (Ctrl+V) ou enviar. Imagem como capa do card, imagens embutidas no documento. O agente lê texto, PDFs e imagens (modelos com visão) com `read_attachment`. |

## Etapa 4 — Visão e automação ✅

| Item | Descrição |
| --- | --- |
| Painel ✅ | Concluídos x criados por semana, tempo médio por coluna (gargalo), cards parados, por prioridade/coluna, progresso das árvores, ações suas x dos agentes; "Analisar com IA" e ferramenta `get_dashboard`. |
| Automações ✅ | Regras "quando → então" por quadro (⚡ no topo do quadro): gatilhos card movido/criado/concluído, etiqueta adicionada, checklist completo; ações marcar checklist, concluir, mover, etiquetas, prioridade, prazo, comentar. Sugestões prontas, encadeamento limitado a 3 níveis e ferramentas para os agentes. |
| Dependências e subtarefas ✅ | "Bloqueado por / Bloqueia" entre cards de qualquer quadro (sem ciclos), 🔒 no quadro; item do checklist vira card-subtarefa e é marcado quando ela é concluída. Ferramentas `add_dependency`, `remove_dependency`, `checklist_item_to_card`. |
| Linha do tempo (Gantt) ✅ | Aba "Linha do tempo" no quadro: barras por coluna, escala dias/semanas/meses, arrastar para mover e puxar as pontas para início/prazo, setas de dependência (vermelhas quando há conflito) e lista de cards sem datas. |

## Etapa 5 — Infraestrutura ✅

| Item | Descrição |
| --- | --- |
| Backup e exportação ✅ | Página **Dados**: backup automático (intervalo e retenção configuráveis) em `data/backups`, backup completo `.json.gz` com anexos, restauração com cópia de segurança prévia, exportação de quadros e documentos em Markdown; ferramenta `create_backup`. |
| Acesso pela rede de casa ✅ | Senha (scrypt) com sessão por cookie de 30 dias, limite de tentativas, proteção CSRF, encerrar sessões; `pnpm dev:lan` / `pnpm start:lan` e a API servindo o front buildado (`pnpm start`). |
| Tempo real ✅ | Triggers no Postgres (LISTEN/NOTIFY) → API → navegador por SSE: mudanças da interface, dos agentes do chat, das rotinas e do MCP aparecem em menos de 1 s; atualização adiada durante o arrastar. |
| Testes e CI ✅ | Vitest (31 testes: recorrência, cards, automações, dependências, backup, senha, ferramentas dos agentes, API, acesso pela rede e CSRF), Playwright no desktop e no celular, GitHub Actions com Postgres a cada push. |
