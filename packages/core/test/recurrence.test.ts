import { describe, expect, it } from 'vitest';
import { describeRecurrence, nextDue, nextOccurrence } from '../src/recurrence.js';
import { positionAt } from '../src/position.js';

const d = (y: number, m: number, day: number, h = 18) => new Date(y, m - 1, day, h, 0, 0);

describe('recorrência', () => {
  it('diária e a cada N dias preservam o horário', () => {
    expect(nextOccurrence({ freq: 'daily' }, d(2026, 11, 28))).toEqual(d(2026, 11, 29));
    expect(nextOccurrence({ freq: 'interval', interval: 3 }, d(2026, 11, 28))).toEqual(d(2026, 12, 1));
  });

  it('dias úteis pulam o fim de semana', () => {
    // 27/11/2026 é sexta
    expect(nextOccurrence({ freq: 'weekdays' }, d(2026, 11, 27))).toEqual(d(2026, 11, 30));
  });

  it('semanal com vários dias vai para o próximo dia marcado', () => {
    // segunda (1) e quarta (3); 30/11/2026 é segunda
    expect(nextOccurrence({ freq: 'weekly', weekdays: [1, 3] }, d(2026, 11, 30))).toEqual(d(2026, 12, 2));
    expect(nextOccurrence({ freq: 'weekly', weekdays: [1, 3] }, d(2026, 12, 2))).toEqual(d(2026, 12, 7));
    expect(nextOccurrence({ freq: 'weekly', interval: 2, weekdays: [1] }, d(2026, 11, 30))).toEqual(d(2026, 12, 14));
  });

  it('mensal no dia 31 cai no último dia do mês', () => {
    expect(nextOccurrence({ freq: 'monthly' }, d(2027, 1, 31))).toEqual(d(2027, 2, 28));
  });

  it('nextDue pula datas que já passaram e respeita until', () => {
    const now = d(2026, 11, 29, 12);
    expect(nextDue({ freq: 'daily' }, d(2026, 11, 20), now)).toEqual(d(2026, 11, 29));
    expect(nextDue({ freq: 'daily', until: '2026-11-25' }, d(2026, 11, 20), now)).toBeNull();
  });

  it('descreve em português', () => {
    expect(describeRecurrence({ freq: 'weekly', weekdays: [1, 3] })).toMatch(/segunda/);
  });
});

describe('posições (fractional indexing)', () => {
  it('insere no começo, meio e fim', () => {
    expect(positionAt([])).toBe(1024);
    expect(positionAt([1024, 2048], 0)).toBe(0);
    expect(positionAt([1024, 2048], 1)).toBe(1536);
    expect(positionAt([1024, 2048])).toBe(3072);
  });
  it('pede renumeração quando o espaço acaba', () => {
    expect(positionAt([1, 1 + 1e-9], 1)).toBeNull();
  });
});
