import { and, asc, eq, isNotNull, lte } from 'drizzle-orm';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import { agentRoutines, type RoutineSchedule } from '../schema.js';
import { routineInputSchema, routineUpdateSchema } from '../validation.js';
import type { z } from 'zod';

/** Próximo horário de execução estritamente depois de `from` (horário local da máquina). */
export function nextRoutineRun(schedule: RoutineSchedule, from = new Date()): Date {
  const [h, m] = schedule.time.split(':').map(Number);
  const allowed =
    schedule.freq === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : schedule.freq === 'weekdays' ? [1, 2, 3, 4, 5] : (schedule.weekdays ?? []);
  for (let i = 0; i < 15; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, h ?? 0, m ?? 0, 0, 0);
    if (d > from && allowed.includes(d.getDay())) return d;
  }
  throw new Error('Agenda da rotina sem dias válidos');
}

const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export function describeSchedule(s: RoutineSchedule) {
  if (s.freq === 'daily') return `todo dia às ${s.time}`;
  if (s.freq === 'weekdays') return `dias úteis às ${s.time}`;
  const days = [...(s.weekdays ?? [])].sort().map((d) => WD[d]);
  const list = days.length > 1 ? `${days.slice(0, -1).join(', ')} e ${days.at(-1)}` : days[0];
  return `toda ${list} às ${s.time}`;
}

export const ROUTINE_TEMPLATES = [
  {
    key: 'weekly-review',
    name: 'Revisão semanal',
    schedule: { freq: 'weekly', weekdays: [5], time: '17:00' } as RoutineSchedule,
    output: 'document' as const,
    prompt: `Faça minha revisão semanal em Markdown, com estes títulos:
## ✅ O que avançou
Cards concluídos nos últimos 7 dias (search_cards com completedAfter = 7 dias atrás), agrupados por quadro.
## ⚠️ Atenção
Atrasados e cards parados há mais de 7 dias (search_cards com overdue e com staleDays: 7). Diga por que cada um merece atenção.
## 🎯 Prioridades para a próxima semana
Até 5 prioridades, considerando prazos e prioridades. Seja direto.
Não altere nada nos quadros; apenas analise.`,
  },
  {
    key: 'daily-plan',
    name: 'Plano do dia',
    schedule: { freq: 'weekdays', time: '07:30' } as RoutineSchedule,
    output: 'conversation' as const,
    prompt: 'Planeje meu dia: use get_my_day, sugira a ordem do que fazer hoje considerando prioridades e atrasados, e diga o que posso adiar. Não altere nada sem eu pedir.',
  },
  {
    key: 'overdue-cleanup',
    name: 'Faxina de atrasados',
    schedule: { freq: 'weekly', weekdays: [1], time: '09:00' } as RoutineSchedule,
    output: 'conversation' as const,
    prompt: 'Liste os cards atrasados e, para cada um, sugira: concluir, adiar (com nova data) ou arquivar. Não execute nada; só proponha.',
  },
];

export async function listRoutines(db: Db) {
  return db.select().from(agentRoutines).orderBy(asc(agentRoutines.createdAt));
}

export async function getRoutine(db: Db, id: string) {
  const [r] = await db.select().from(agentRoutines).where(eq(agentRoutines.id, id));
  if (!r) throw new NotFoundError('Rotina', id);
  return r;
}

export async function createRoutine(db: Db, input: z.input<typeof routineInputSchema>) {
  const data = routineInputSchema.parse(input);
  const [r] = await db
    .insert(agentRoutines)
    .values({ ...data, nextRunAt: data.enabled === false ? null : nextRoutineRun(data.schedule) })
    .returning();
  return r!;
}

export async function updateRoutine(db: Db, id: string, input: z.input<typeof routineUpdateSchema>) {
  const data = routineUpdateSchema.parse(input);
  const current = await getRoutine(db, id);
  const schedule = data.schedule ?? current.schedule;
  const enabled = data.enabled ?? current.enabled;
  const [r] = await db
    .update(agentRoutines)
    .set({ ...data, nextRunAt: enabled ? nextRoutineRun(schedule) : null })
    .where(eq(agentRoutines.id, id))
    .returning();
  return r!;
}

export async function deleteRoutine(db: Db, id: string) {
  const [r] = await db.delete(agentRoutines).where(eq(agentRoutines.id, id)).returning({ id: agentRoutines.id });
  if (!r) throw new NotFoundError('Rotina', id);
}

/** Rotinas vencidas; já reagenda a próxima execução (evita rodar duas vezes). */
export async function claimDueRoutines(db: Db, now = new Date()) {
  const due = await db
    .select()
    .from(agentRoutines)
    .where(and(eq(agentRoutines.enabled, true), isNotNull(agentRoutines.nextRunAt), lte(agentRoutines.nextRunAt, now)));
  const claimed = [];
  for (const r of due) {
    // Perdeu o horário há mais de 3 dias (app desligado): só reagenda
    const missedTooLong = now.getTime() - r.nextRunAt!.getTime() > 3 * 86_400_000;
    await db.update(agentRoutines).set({ nextRunAt: nextRoutineRun(r.schedule, now) }).where(eq(agentRoutines.id, r.id));
    if (!missedTooLong) claimed.push(r);
  }
  return claimed;
}

export async function recordRoutineRun(
  db: Db,
  id: string,
  result: { status: 'ok' | 'error' | 'running'; message?: string; conversationId?: string; documentId?: string },
) {
  await db
    .update(agentRoutines)
    .set({
      lastStatus: result.status,
      lastMessage: result.message ?? null,
      ...(result.status === 'running' ? { lastRunAt: new Date() } : {}),
      ...(result.conversationId ? { lastConversationId: result.conversationId } : {}),
      ...(result.documentId ? { lastDocumentId: result.documentId } : {}),
    })
    .where(eq(agentRoutines.id, id));
}
