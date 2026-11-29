import { beforeEach, describe, expect, it } from 'vitest';
import {
  createCard,
  createDocument,
  createSessionToken,
  decodeBackup,
  encodeBackup,
  exportAll,
  getBoardDetail,
  listDocuments,
  restoreAll,
  revokeSessions,
  saveLlmSettings,
  setPassword,
  verifyPassword,
  verifySessionToken,
  getLlmSettings,
} from '../src/index.js';
import { db, makeBoard, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('backup', () => {
  it('exporta e restaura tudo, sem levar chaves de API por padrão', async () => {
    const { todo } = await makeBoard('Backup');
    await createCard(db, todo.id, { title: 'Card salvo', dueDate: new Date('2027-01-02T12:00:00Z').toISOString() });
    await createDocument(db, { title: 'Doc salvo', content: '# oi' });
    await saveLlmSettings(db, { anthropic: { apiKey: 'sk-secreta', model: 'x' } });
    await setPassword(db, { next: 'senha123' });

    const file = encodeBackup(await exportAll(db));
    expect(file.toString('latin1')).not.toContain('sk-secreta');
    const backup = decodeBackup(file);
    expect(JSON.stringify(backup.tables.appSettings)).not.toMatch(/passwordHash|"auth"/);

    await resetDb();
    await saveLlmSettings(db, { anthropic: { apiKey: 'sk-atual' } });
    await setPassword(db, { next: 'outra-senha' });
    const r = await restoreAll(db, backup);
    expect(r.counts.cards).toBe(1);
    const board = await getBoardDetail(db, todo.boardId);
    expect(new Date(board.columns[0]!.cards[0]!.dueDate!).toISOString()).toBe('2027-01-02T12:00:00.000Z');
    expect((await listDocuments(db)).map((d) => d.title)).toContain('Doc salvo');
    // a chave e a senha desta máquina continuam
    expect((await getLlmSettings(db)).anthropic?.apiKey).toBe('sk-atual');
    expect(await verifyPassword(db, 'outra-senha')).toBe(true);
  });

  it('recusa arquivos que não são backup', () => {
    expect(() => decodeBackup(Buffer.from('{"a":1}'))).toThrow(/não é um backup/);
    expect(() => decodeBackup(Buffer.from('lixo'))).toThrow();
  });
});

describe('senha e sessões', () => {
  it('troca de senha exige a atual e sessões podem ser revogadas', async () => {
    await setPassword(db, { next: 'senha123' });
    await expect(setPassword(db, { next: 'nova1234' })).rejects.toThrow(/atual/);
    await expect(setPassword(db, { current: 'senha123', next: '123' })).rejects.toThrow(/6/);
    expect(await verifyPassword(db, 'senha123')).toBe(true);
    expect(await verifyPassword(db, 'errada')).toBe(false);

    const token = await createSessionToken(db);
    expect(await verifySessionToken(db, token)).toBe(true);
    expect(await verifySessionToken(db, token.replace(/.$/, 'x'))).toBe(false);
    expect(await verifySessionToken(db, `1.${token.split('.')[1]}`)).toBe(false);
    await revokeSessions(db);
    expect(await verifySessionToken(db, token)).toBe(false);
  });
});
