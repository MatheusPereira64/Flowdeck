import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db.js';
import { NotFoundError } from '../errors.js';
import type { ChecklistItem } from '../schema.js';
import { createCard, getCard } from './cards.js';
import { getSetting, setSetting } from './settings.js';
import type { Actor } from './activity.js';

/** Templates de card (guardados em app_settings). Etiquetas viram nomes para funcionar em qualquer quadro. */
export type CardTemplate = {
  id: string;
  name: string;
  title: string;
  description: string;
  priority: 'none' | 'low' | 'medium' | 'high' | 'urgent';
  color: string | null;
  checklist: ChecklistItem[];
  createdAt: string;
};

const KEY = 'card_templates';

export async function listCardTemplates(db: Db): Promise<CardTemplate[]> {
  return ((await getSetting<{ items: CardTemplate[] }>(db, KEY))?.items ?? []).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

async function save(db: Db, items: CardTemplate[]) {
  await setSetting(db, KEY, { items });
}

export async function createTemplateFromCard(db: Db, cardId: string, input: { name?: string }) {
  const { name } = z.object({ name: z.string().trim().max(120).optional() }).parse(input);
  const card = await getCard(db, cardId);
  const tpl: CardTemplate = {
    id: randomUUID(),
    name: name || card.title,
    title: card.title,
    description: card.description,
    priority: card.priority,
    color: card.color,
    checklist: card.checklist.map(({ cardId: _c, ...i }) => ({ ...i, done: false })),
    createdAt: new Date().toISOString(),
  };
  await save(db, [...(await listCardTemplates(db)), tpl]);
  return tpl;
}

export async function deleteCardTemplate(db: Db, id: string) {
  const items = await listCardTemplates(db);
  if (!items.some((t) => t.id === id)) throw new NotFoundError('Template', id);
  await save(db, items.filter((t) => t.id !== id));
}

export async function createCardFromTemplate(db: Db, templateId: string, columnId: string, actor: Actor = 'user') {
  const tpl = (await listCardTemplates(db)).find((t) => t.id === templateId);
  if (!tpl) throw new NotFoundError('Template', templateId);
  return createCard(
    db,
    columnId,
    { title: tpl.title, description: tpl.description, priority: tpl.priority, color: tpl.color, checklist: tpl.checklist.map(({ cardId: _c, ...i }) => ({ ...i, id: randomUUID() })) },
    actor,
  );
}
