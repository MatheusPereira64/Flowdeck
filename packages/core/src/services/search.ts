import { and, desc, eq, exists, ilike, or, sql } from 'drizzle-orm';
import type { Db } from '../db.js';
import { boards, cards, chatConversations, chatMessages, columns, documents, drawings, planTrees } from '../schema.js';

export type SearchHit = {
  type: 'card' | 'document' | 'board' | 'plan' | 'drawing' | 'conversation';
  id: string;
  title: string;
  subtitle: string;
  snippet: string | null;
  href: string;
  color?: string;
  emoji?: string;
  done?: boolean;
};

const like = (q: string) => `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;

/** Trecho de ~140 caracteres ao redor da primeira ocorrência (sem marcação Markdown). */
export function snippetAround(text: string, q: string, size = 140): string | null {
  const plain = text.replace(/[#>*_`~|]/g, ' ').replace(/\s+/g, ' ').trim();
  const i = plain.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return null;
  const start = Math.max(0, i - Math.floor((size - q.length) / 2));
  const s = plain.slice(start, start + size);
  return `${start > 0 ? '…' : ''}${s}${start + size < plain.length ? '…' : ''}`;
}

/** Ordena: título começa com o termo > título contém > só no conteúdo. */
function rank(title: string, q: string) {
  const t = title.toLowerCase();
  const k = q.toLowerCase();
  return t.startsWith(k) ? 0 : t.includes(k) ? 1 : 2;
}

/** Busca em quadros, cards, documentos, árvores, desenhos e conversas. */
export async function searchEverything(db: Db, query: string, perType = 6): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const p = like(q);
  const lim = Math.min(perType, 20);

  const [cardRows, docRows, boardRows, planRows, drawRows, convRows] = await Promise.all([
    db
      .select({ c: cards, boardName: boards.name, boardColor: boards.color, columnName: columns.name })
      .from(cards)
      .innerJoin(boards, eq(boards.id, cards.boardId))
      .innerJoin(columns, eq(columns.id, cards.columnId))
      .where(and(eq(cards.archived, false), or(ilike(cards.title, p), ilike(cards.description, p), sql`${cards.checklist}::text ilike ${p}`)))
      .orderBy(desc(cards.updatedAt))
      .limit(lim * 2),
    db
      .select()
      .from(documents)
      .where(or(ilike(documents.title, p), ilike(documents.content, p), sql`${documents.tags}::text ilike ${p}`))
      .orderBy(desc(documents.updatedAt))
      .limit(lim * 2),
    db
      .select()
      .from(boards)
      .where(and(eq(boards.archived, false), or(ilike(boards.name, p), ilike(boards.description, p))))
      .limit(lim),
    db
      .select()
      .from(planTrees)
      .where(or(ilike(planTrees.name, p), ilike(planTrees.description, p), sql`${planTrees.nodes}::text ilike ${p}`))
      .limit(lim),
    db.select({ id: drawings.id, name: drawings.name, updatedAt: drawings.updatedAt }).from(drawings).where(ilike(drawings.name, p)).limit(lim),
    db
      .select()
      .from(chatConversations)
      .where(
        or(
          ilike(chatConversations.title, p),
          exists(db.select({ x: sql`1` }).from(chatMessages).where(and(eq(chatMessages.conversationId, chatConversations.id), ilike(chatMessages.content, p)))),
        ),
      )
      .orderBy(desc(chatConversations.updatedAt))
      .limit(lim),
  ]);

  const hits: (SearchHit & { r: number })[] = [];
  for (const { c, boardName, boardColor, columnName } of cardRows) {
    hits.push({
      type: 'card',
      id: c.id,
      title: c.title,
      subtitle: `${boardName} · ${columnName}`,
      snippet: rank(c.title, q) < 2 ? null : (snippetAround(c.description, q) ?? snippetAround(c.checklist.map((i) => i.text).join(' · '), q)),
      href: `/boards/${c.boardId}?card=${c.id}`,
      color: c.color ?? boardColor,
      done: !!c.completedAt,
      r: rank(c.title, q),
    });
  }
  for (const d of docRows) {
    hits.push({
      type: 'document',
      id: d.id,
      title: d.title,
      subtitle: d.tags.map((t) => `#${t}`).join(' ') || 'Documento',
      snippet: snippetAround(d.content, q),
      href: `/documents/${d.id}`,
      emoji: d.emoji,
      r: rank(d.title, q),
    });
  }
  for (const b of boardRows) hits.push({ type: 'board', id: b.id, title: b.name, subtitle: b.description || 'Quadro', snippet: null, href: `/boards/${b.id}`, color: b.color, r: rank(b.name, q) });
  for (const t of planRows) {
    const node = t.nodes.find((n) => n.data.label.toLowerCase().includes(q.toLowerCase()));
    hits.push({
      type: 'plan',
      id: t.id,
      title: t.name,
      subtitle: `Árvore de planos · ${t.nodes.length} etapas`,
      snippet: node && rank(t.name, q) === 2 ? `Etapa: ${node.data.label}` : null,
      href: `/plans/${t.id}`,
      r: rank(t.name, q),
    });
  }
  for (const d of drawRows) hits.push({ type: 'drawing', id: d.id, title: d.name, subtitle: 'Desenho', snippet: null, href: `/drawings/${d.id}`, r: rank(d.name, q) });
  for (const c of convRows) hits.push({ type: 'conversation', id: c.id, title: c.title, subtitle: 'Conversa com IA', snippet: null, href: `/chat/${c.id}`, r: rank(c.title, q) });

  const order: SearchHit['type'][] = ['card', 'document', 'board', 'plan', 'drawing', 'conversation'];
  return hits
    .sort((a, b) => a.r - b.r || order.indexOf(a.type) - order.indexOf(b.type))
    .reduce<SearchHit[]>((acc, { r: _r, ...h }) => {
      if (acc.filter((x) => x.type === h.type).length < lim) acc.push(h);
      return acc;
    }, []);
}
