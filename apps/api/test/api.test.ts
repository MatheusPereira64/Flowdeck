import { sql } from 'drizzle-orm';
import { getDb } from '@kanban/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const db = getDb();
let app: Awaited<ReturnType<typeof buildApp>>;
const LAN = '192.168.0.42';

beforeAll(async () => {
  app = await buildApp({ db, logger: false });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await db.execute(sql.raw('TRUNCATE "boards", "documents", "app_settings", "activity" RESTART IDENTITY CASCADE'));
});

const json = (r: { body: string }) => JSON.parse(r.body);

describe('API', () => {
  it('health e CRUD básico de quadro/card', async () => {
    expect(json(await app.inject('/api/health'))).toEqual({ ok: true });
    const board = json(await app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'API' } }));
    const detail = json(await app.inject(`/api/boards/${board.id}`));
    const col = detail.columns[0];
    const card = await app.inject({ method: 'POST', url: `/api/columns/${col.id}/cards`, payload: { title: 'Via API' }, headers: { 'x-actor': 'agent:teste' } });
    expect(card.statusCode).toBe(201);
    const bad = await app.inject({ method: 'POST', url: `/api/columns/${col.id}/cards`, payload: { title: '' } });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject(`/api/cards/${crypto.randomUUID()}`);
    expect(missing.statusCode).toBe(404);
  });

  it('exportação Markdown do quadro', async () => {
    const board = json(await app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'Markdown', columns: ['A', 'B'] } }));
    const res = await app.inject(`/api/boards/${board.id}/export.md`);
    expect(res.headers['content-type']).toMatch(/markdown/);
    expect(res.body).toMatch(/^# Markdown/);
    expect(res.body).toMatch(/## A \(0\)/);
  });
});

describe('acesso pela rede', () => {
  it('sem senha: a rede é bloqueada e este computador passa', async () => {
    expect((await app.inject('/api/boards')).statusCode).toBe(200);
    const remote = await app.inject({ url: '/api/boards', remoteAddress: LAN });
    expect(remote.statusCode).toBe(401);
    expect(json(remote).code).toBe('NO_PASSWORD');
    // só o computador define a primeira senha
    const r = await app.inject({ method: 'PUT', url: '/api/auth/password', payload: { next: 'senha123' }, remoteAddress: LAN });
    expect(r.statusCode).toBe(401);
  });

  it('com senha: login, cookie, limite de tentativas e logout', async () => {
    await app.inject({ method: 'PUT', url: '/api/auth/password', payload: { next: 'senha123' } });
    expect(json(await app.inject({ url: '/api/boards', remoteAddress: LAN })).code).toBe('LOGIN_REQUIRED');

    const ok = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'senha123' }, remoteAddress: LAN });
    expect(ok.statusCode).toBe(200);
    const cookie = String(ok.headers['set-cookie']).split(';')[0]!;
    expect(cookie).toMatch(/^fd_session=/);
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly/);
    expect((await app.inject({ url: '/api/boards', remoteAddress: LAN, headers: { cookie } })).statusCode).toBe(200);

    const ip = '192.168.0.99';
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'x' }, remoteAddress: ip })).statusCode);
    expect(codes.slice(0, 5).every((c) => c === 401)).toBe(true);
    expect(codes[5]).toBe(429);

    // remover a senha só no próprio computador
    expect((await app.inject({ method: 'DELETE', url: '/api/auth/password', payload: { current: 'senha123' }, remoteAddress: LAN, headers: { cookie } })).statusCode).toBe(403);
  });

  it('IP do proxy do Vite (X-Forwarded-For) só vale vindo do loopback', async () => {
    const viaProxy = await app.inject({ url: '/api/boards', headers: { 'x-forwarded-for': LAN } });
    expect(viaProxy.statusCode).toBe(401);
    // alguém na rede tentando se passar pelo computador
    const spoof = await app.inject({ url: '/api/boards', remoteAddress: LAN, headers: { 'x-forwarded-for': '127.0.0.1' } });
    expect(spoof.statusCode).toBe(401);
  });

  it('bloqueia requisições que alteram dados vindas de outros sites (CSRF)', async () => {
    const evil = await app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'x' }, headers: { origin: 'http://evil.example' } });
    expect(evil.statusCode).toBe(403);
    const same = await app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'ok' }, headers: { origin: 'http://localhost:80', host: 'localhost:80' } });
    expect(same.statusCode).toBe(201);
    const lan = await app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'lan' }, headers: { origin: 'http://192.168.0.5:5173', host: '192.168.0.5:5173' } });
    expect(lan.statusCode).toBe(201);
  });
});
