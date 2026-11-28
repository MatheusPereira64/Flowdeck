import { randomUUID } from 'node:crypto';

/**
 * Gera elementos mínimos do Excalidraw no servidor. O editor (`restore()` do Excalidraw)
 * completa os campos ausentes ao abrir a cena.
 */
export type ShapeKind = 'rectangle' | 'ellipse' | 'diamond' | 'text' | 'arrow';
export type ShapeSpec = {
  ref?: string;
  type: ShapeKind;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  color?: string;
  /** Para setas: ref (ou índice) das formas ligadas */
  from?: string;
  to?: string;
};

type El = Record<string, unknown> & { id: string; type: string; x: number; y: number; width: number; height: number };

const FONT_SIZE = 20;
const rnd = () => Math.floor(Math.random() * 2 ** 31);

function base(type: string, x: number, y: number, width: number, height: number, extra: Record<string, unknown> = {}): El {
  return {
    id: randomUUID(),
    type,
    x,
    y,
    width,
    height,
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: rnd(),
    version: 1,
    versionNonce: rnd(),
    isDeleted: false,
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
    ...extra,
  };
}

function measure(text: string) {
  const lines = text.split('\n');
  const longest = Math.max(...lines.map((l) => l.length), 1);
  return { width: Math.ceil(longest * FONT_SIZE * 0.58), height: Math.ceil(lines.length * FONT_SIZE * 1.25) };
}

function textEl(text: string, cx: number, cy: number, containerId: string | null, color: string): El {
  const m = measure(text);
  return base('text', cx - m.width / 2, cy - m.height / 2, m.width, m.height, {
    strokeColor: color,
    text,
    originalText: text,
    fontSize: FONT_SIZE,
    fontFamily: 5,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId,
    lineHeight: 1.25,
    autoResize: true,
    boundElements: null,
  });
}

/** Ponto na borda do retângulo `b` na direção de (tx, ty). */
function edgePoint(b: El, tx: number, ty: number) {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const sx = dx === 0 ? Infinity : b.width / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : b.height / 2 / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

const PALETTE: Record<string, { stroke: string; fill: string }> = {
  default: { stroke: '#1e1e1e', fill: 'transparent' },
};
function colors(color?: string) {
  if (!color) return PALETTE.default!;
  return { stroke: color, fill: `${color}22` };
}

/**
 * Converte especificações simples em elementos. Formas sem x/y são posicionadas
 * automaticamente numa grade a partir de `origin`.
 */
export function buildElements(specs: ShapeSpec[], origin = { x: 0, y: 0 }): El[] {
  const out: El[] = [];
  const byRef = new Map<string, El>();
  let autoIndex = 0;

  for (const [i, s] of specs.entries()) {
    if (s.type === 'arrow') continue;
    const c = colors(s.color);
    const w = s.width ?? (s.type === 'text' ? measure(s.text ?? '').width : Math.max(160, measure(s.text ?? '').width + 40));
    const h = s.height ?? (s.type === 'text' ? measure(s.text ?? '').height : 80);
    const x = s.x ?? origin.x + (autoIndex % 4) * 240;
    const y = s.y ?? origin.y + Math.floor(autoIndex / 4) * 160;
    if (s.x === undefined || s.y === undefined) autoIndex++;

    if (s.type === 'text') {
      const t = textEl(s.text ?? '', x + w / 2, y + h / 2, null, c.stroke);
      out.push(t);
      byRef.set(s.ref ?? String(i), t);
      continue;
    }
    const shape = base(s.type, x, y, w, h, {
      strokeColor: c.stroke,
      backgroundColor: c.fill,
      roundness: s.type === 'rectangle' ? { type: 3 } : { type: 2 },
    });
    out.push(shape);
    byRef.set(s.ref ?? String(i), shape);
    if (s.text) {
      const t = textEl(s.text, x + w / 2, y + h / 2, shape.id, c.stroke);
      (shape.boundElements as unknown[]).push({ type: 'text', id: t.id });
      out.push(t);
    }
  }

  for (const s of specs) {
    if (s.type !== 'arrow') continue;
    const a = s.from ? byRef.get(s.from) : undefined;
    const b = s.to ? byRef.get(s.to) : undefined;
    let start: { x: number; y: number };
    let end: { x: number; y: number };
    if (a && b) {
      start = edgePoint(a, b.x + b.width / 2, b.y + b.height / 2);
      end = edgePoint(b, a.x + a.width / 2, a.y + a.height / 2);
    } else {
      start = { x: s.x ?? origin.x, y: s.y ?? origin.y };
      end = { x: start.x + (s.width ?? 150), y: start.y + (s.height ?? 0) };
    }
    const arrow = base('arrow', start.x, start.y, Math.abs(end.x - start.x), Math.abs(end.y - start.y), {
      strokeColor: colors(s.color).stroke,
      roundness: { type: 2 },
      points: [
        [0, 0],
        [end.x - start.x, end.y - start.y],
      ],
      lastCommittedPoint: null,
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
      startBinding: a ? { elementId: a.id, focus: 0, gap: 6 } : null,
      endBinding: b ? { elementId: b.id, focus: 0, gap: 6 } : null,
    });
    for (const target of [a, b]) {
      if (!target) continue;
      target.boundElements = [...((target.boundElements as unknown[] | null) ?? []), { type: 'arrow', id: arrow.id }];
    }
    out.push(arrow);
  }
  return out;
}

/** Fluxograma: caixas em sequência ligadas por setas. */
export function flowchartSpecs(steps: string[], direction: 'vertical' | 'horizontal', origin: { x: number; y: number }): ShapeSpec[] {
  const specs: ShapeSpec[] = steps.map((text, i) => {
    const decision = text.trim().endsWith('?');
    return {
      ref: `s${i}`,
      type: decision ? 'diamond' : i === 0 || i === steps.length - 1 ? 'ellipse' : 'rectangle',
      text,
      width: Math.max(180, measure(text).width + (decision ? 90 : 50)),
      height: decision ? 110 : 80,
      x: direction === 'vertical' ? origin.x : origin.x + i * 280,
      y: direction === 'vertical' ? origin.y + i * 160 : origin.y,
      color: i === 0 ? '#2f9e44' : i === steps.length - 1 ? '#1971c2' : decision ? '#f08c00' : undefined,
    };
  });
  // Centraliza as caixas no eixo do fluxo
  const maxW = Math.max(...specs.map((s) => s.width!));
  for (const s of specs) if (direction === 'vertical') s.x = origin.x + (maxW - s.width!) / 2;
  for (let i = 0; i < steps.length - 1; i++) specs.push({ type: 'arrow', from: `s${i}`, to: `s${i + 1}` });
  return specs;
}

/** Mapa mental: nó central com ramos em círculo e filhos ao redor de cada ramo. */
export function mindmapSpecs(center: string, branches: { label: string; children?: string[] }[], origin: { x: number; y: number }): ShapeSpec[] {
  const specs: ShapeSpec[] = [{ ref: 'c', type: 'ellipse', text: center, x: origin.x - 110, y: origin.y - 50, width: 220, height: 100, color: '#6741d9' }];
  const n = Math.max(branches.length, 1);
  const colorsList = ['#1971c2', '#2f9e44', '#f08c00', '#e03131', '#0c8599', '#9c36b5'];
  branches.forEach((b, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    const bx = origin.x + Math.cos(angle) * 340;
    const by = origin.y + Math.sin(angle) * 240;
    const color = colorsList[i % colorsList.length];
    specs.push({ ref: `b${i}`, type: 'rectangle', text: b.label, x: bx - 90, y: by - 35, width: 180, height: 70, color });
    specs.push({ type: 'arrow', from: 'c', to: `b${i}`, color });
    (b.children ?? []).forEach((child, j) => {
      const m = b.children!.length;
      const spread = (j - (m - 1) / 2) * 0.45;
      const cx = bx + Math.cos(angle + spread) * 230;
      const cy = by + Math.sin(angle + spread) * 170;
      specs.push({ ref: `b${i}c${j}`, type: 'text', text: child, x: cx - 70, y: cy - 14, color });
      specs.push({ type: 'arrow', from: `b${i}`, to: `b${i}c${j}`, color });
    });
  });
  return specs;
}

/** Calcula a origem para novos elementos: abaixo do que já existe na cena. */
export function nextOrigin(elements: { x: number; y: number; height: number; isDeleted?: boolean }[]) {
  const live = elements.filter((e) => !e.isDeleted);
  if (!live.length) return { x: 0, y: 0 };
  const bottom = Math.max(...live.map((e) => e.y + (e.height ?? 0)));
  const left = Math.min(...live.map((e) => e.x));
  return { x: left, y: bottom + 120 };
}
