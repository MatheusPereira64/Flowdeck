/**
 * Regras de recorrência dos cards (datas em horário LOCAL do servidor — o app roda na sua máquina).
 */
export type RecurrenceFreq = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'interval';
export type Recurrence = {
  freq: RecurrenceFreq;
  /** daily/interval: a cada N dias · weekly: a cada N semanas · monthly: a cada N meses */
  interval?: number;
  /** weekly: dias da semana (0 = domingo) */
  weekdays?: number[];
  /** Última data permitida (ISO). Depois dela, não gera mais ocorrências. */
  until?: string | null;
};

const DAY = 86_400_000;
/** "2027-06-30" vira o fim desse dia no horário local (evita voltar um dia por causa do UTC). */
export function parseUntil(until: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(until);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59) : new Date(until);
}
const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};
const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  // Dia 31 em mês de 30 dias → último dia do mês
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
};

/** Próxima data estritamente depois de `from`, preservando o horário. */
export function nextOccurrence(rule: Recurrence, from: Date): Date {
  const n = Math.max(1, rule.interval ?? 1);
  switch (rule.freq) {
    case 'daily':
    case 'interval':
      return addDays(from, n);
    case 'weekdays': {
      let d = addDays(from, 1);
      while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, 1);
      return d;
    }
    case 'monthly':
      return addMonths(from, n);
    case 'weekly': {
      const days = [...new Set(rule.weekdays?.length ? rule.weekdays : [from.getDay()])].sort();
      // Próximo dia marcado ainda nesta semana
      const later = days.find((wd) => wd > from.getDay());
      if (later !== undefined) return addDays(from, later - from.getDay());
      // Volta para o primeiro dia marcado, N semanas depois
      const toSunday = 7 - from.getDay();
      return addDays(from, toSunday + (n - 1) * 7 + days[0]!);
    }
  }
}

/**
 * Próxima ocorrência a partir do prazo atual, pulando datas que já passaram
 * (concluir com atraso não gera um card já atrasado). Retorna null se passar de `until`.
 */
export function nextDue(rule: Recurrence, currentDue: Date | null, now = new Date()): Date | null {
  let next = nextOccurrence(rule, currentDue ?? now);
  for (let i = 0; i < 1000 && next.getTime() < now.getTime() - DAY / 2; i++) next = nextOccurrence(rule, next);
  if (rule.until && next.getTime() > parseUntil(rule.until).getTime()) return null;
  return next;
}

const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Descrição em português (ex.: "toda segunda e quarta"). */
export function describeRecurrence(rule: Recurrence): string {
  const n = Math.max(1, rule.interval ?? 1);
  let text: string;
  switch (rule.freq) {
    case 'daily':
      text = n === 1 ? 'todo dia' : `a cada ${n} dias`;
      break;
    case 'interval':
      text = `a cada ${n} dias`;
      break;
    case 'weekdays':
      text = 'dias úteis';
      break;
    case 'monthly':
      text = n === 1 ? 'todo mês' : `a cada ${n} meses`;
      break;
    case 'weekly': {
      const days = [...new Set(rule.weekdays ?? [])].sort().map((d) => WD[d]);
      const list = days.length > 1 ? `${days.slice(0, -1).join(', ')} e ${days.at(-1)}` : (days[0] ?? 'semana');
      text = n === 1 ? `toda ${list}` : `a cada ${n} semanas (${list})`;
      break;
    }
  }
  return rule.until ? `${text}, até ${parseUntil(rule.until).toLocaleDateString('pt-BR')}` : text;
}
