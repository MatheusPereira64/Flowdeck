const STEP = 1024;
const MIN_GAP = 1e-6;

/**
 * Calcula a posição (fractional indexing) para inserir um item no `index`
 * de uma lista já ordenada (sem o próprio item).
 * Retorna `null` quando o espaço entre vizinhos ficou pequeno demais — o chamador
 * deve renumerar a lista.
 */
export function positionAt(sorted: number[], index?: number): number | null {
  const i = index === undefined ? sorted.length : Math.max(0, Math.min(index, sorted.length));
  const before = sorted[i - 1];
  const after = sorted[i];
  if (before === undefined && after === undefined) return STEP;
  if (before === undefined) return after! - STEP;
  if (after === undefined) return before + STEP;
  const mid = (before + after) / 2;
  return after - before < MIN_GAP ? null : mid;
}

/** Posições uniformes para renumerar uma lista com `count` itens. */
export function evenPositions(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i + 1) * STEP);
}
