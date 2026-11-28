import {
  claimDueRoutines,
  createConversation,
  createDocument,
  getRoutine,
  recordRoutineRun,
  type Db,
} from '@kanban/core';
import type { FastifyBaseLogger } from 'fastify';
import { agentFor, runConversationTurn } from './conversation.js';

const running = new Set<string>();

/** Executa uma rotina agora: cria a conversa, roda o agente e (opcional) salva o resultado em Documentos. */
export async function runRoutine(db: Db, routineId: string, log?: FastifyBaseLogger) {
  if (running.has(routineId)) return { skipped: true };
  running.add(routineId);
  try {
    const r = await getRoutine(db, routineId);
    const agent = await agentFor(db, r.agentId);
    await recordRoutineRun(db, r.id, { status: 'running' });
    const date = new Date().toLocaleDateString('pt-BR');
    const conv = await createConversation(db, { title: `${r.name} — ${date}`, agentId: agent.id });
    const turn = await runConversationTurn(db, conv.id, r.prompt, {
      extraInstructions: `Esta é a rotina automática "${r.name}". O usuário não está acompanhando em tempo real: entregue o resultado completo e bem organizado.`,
    });
    if (!turn.ok) {
      await recordRoutineRun(db, r.id, { status: 'error', message: turn.assistantMessage.content, conversationId: conv.id });
      return { ok: false, conversationId: conv.id };
    }
    let documentId: string | undefined;
    if (r.output === 'document') {
      const doc = await createDocument(db, {
        title: `${r.name} — ${date}`,
        emoji: agent.emoji || '🤖',
        tags: ['rotina', r.name.toLowerCase()],
        content: `${turn.assistantMessage.content}\n\n---\n_Gerado automaticamente por ${agent.name} em ${new Date().toLocaleString('pt-BR')}._`,
      });
      documentId = doc.id;
    }
    await recordRoutineRun(db, r.id, { status: 'ok', message: turn.assistantMessage.content.slice(0, 280), conversationId: conv.id, documentId });
    return { ok: true, conversationId: conv.id, documentId };
  } catch (err) {
    log?.error(err);
    await recordRoutineRun(db, routineId, { status: 'error', message: err instanceof Error ? err.message : String(err) }).catch(() => {});
    return { ok: false };
  } finally {
    running.delete(routineId);
  }
}

/** Agendador: verifica a cada 30s as rotinas vencidas (inclui as perdidas com o app desligado, até 3 dias). */
export function startRoutineScheduler(db: Db, log: FastifyBaseLogger) {
  const tick = async () => {
    try {
      for (const r of await claimDueRoutines(db)) {
        log.info(`Rotina "${r.name}" iniciada`);
        await runRoutine(db, r.id, log);
      }
    } catch (err) {
      log.error(err, 'Falha no agendador de rotinas');
    }
  };
  const timer = setInterval(() => void tick(), 30_000);
  setTimeout(() => void tick(), 5_000);
  return () => clearInterval(timer);
}
