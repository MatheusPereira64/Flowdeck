import type { Priority } from '@kanban/core/types';

export const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  none: { label: 'Sem prioridade', className: 'bg-zinc-500/15 text-zinc-500' },
  low: { label: 'Baixa', className: 'bg-sky-500/15 text-sky-500' },
  medium: { label: 'Média', className: 'bg-amber-500/15 text-amber-500' },
  high: { label: 'Alta', className: 'bg-orange-500/15 text-orange-500' },
  urgent: { label: 'Urgente', className: 'bg-red-500/15 text-red-500' },
};

export const SWATCHES = [
  '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b',
  '#22c55e', '#14b8a6', '#0ea5e9', '#3b82f6', '#64748b', '#a1a1aa',
];

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function formatDue(iso: string, withTime = false) {
  return (withTime ? dateTimeFmt : dateFmt).format(new Date(iso));
}

export type DueState = 'overdue' | 'today' | 'soon' | 'later';
export function dueState(iso: string): DueState {
  const due = new Date(iso);
  const now = new Date();
  if (due.getTime() < now.getTime()) return 'overdue';
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (due < startOfTomorrow) return 'today';
  if (due.getTime() - now.getTime() < 3 * 86_400_000) return 'soon';
  return 'later';
}

export const DUE_CLASS: Record<DueState, string> = {
  overdue: 'bg-red-500/15 text-red-500',
  today: 'bg-amber-500/15 text-amber-500',
  soon: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
  later: 'bg-zinc-500/10 text-zinc-500',
};

/** <input type="datetime-local"> trabalha em horário local, sem fuso. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

export function uid() {
  return crypto.randomUUID();
}
