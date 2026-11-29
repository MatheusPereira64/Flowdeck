import {
  createSessionToken,
  getAuthStatus,
  removePassword,
  revokeSessions,
  SESSION_DAYS,
  setPassword,
  setRequireLocal,
  verifyPassword,
  verifySessionToken,
  type Db,
} from '@kanban/core';
import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { networkInterfaces } from 'node:os';
import { z } from 'zod';

const COOKIE = 'fd_session';

const isLoopback = (ip: string) => ip === '::1' || ip.startsWith('127.') || ip === '::ffff:127.0.0.1' || /^::ffff:127\./.test(ip);

/**
 * IP de quem fez a requisição. O proxy do Vite (modo dev) conecta pelo loopback e manda o IP real em
 * X-Forwarded-For; só confiamos nesse header quando a conexão vem da própria máquina.
 */
export function clientIp(req: FastifyRequest) {
  const peer = req.socket.remoteAddress ?? '';
  if (isLoopback(peer)) {
    const xff = req.headers['x-forwarded-for'];
    const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return peer;
}

export const isLocalRequest = (req: FastifyRequest) => isLoopback(clientIp(req));

function readCookie(req: FastifyRequest, name: string) {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

// Status da senha muda raramente: cache curto para não consultar o banco a cada requisição
let cache: { at: number; value: Awaited<ReturnType<typeof getAuthStatus>> } | null = null;
async function status(db: Db) {
  if (!cache || Date.now() - cache.at > 3000) cache = { at: Date.now(), value: await getAuthStatus(db) };
  return cache.value;
}
const invalidate = () => {
  cache = null;
};

async function isAuthenticated(db: Db, req: FastifyRequest) {
  return verifySessionToken(db, readCookie(req, COOKIE));
}

/** Decide se a requisição pode seguir. Local (sem "exigir senha aqui") sempre pode. */
async function access(db: Db, req: FastifyRequest): Promise<'ok' | 'login' | 'no-password'> {
  const st = await status(db);
  if (isLocalRequest(req) && !st.requireLocal) return 'ok';
  if (!st.passwordSet) return 'no-password';
  return (await isAuthenticated(db, req)) ? 'ok' : 'login';
}

const PUBLIC = [/^\/api\/health$/, /^\/api\/auth(\/|$)/];

export function registerAuthGuard(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0]!;
    // CSRF: navegadores mandam Origin em POST/PUT/DELETE vindos de outros sites; só aceitamos a própria origem
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && path.startsWith('/api')) {
      const origin = req.headers.origin;
      if (origin && origin !== 'null') {
        let ok = false;
        try {
          const o = new URL(origin);
          const norm = (h?: string | string[]) => String(Array.isArray(h) ? h[0] : (h ?? '')).replace(/:(80|443)$/, '');
          ok = norm(o.host) === norm(req.headers.host) || norm(o.host) === norm(req.headers['x-forwarded-host']) || origin === (process.env.WEB_ORIGIN ?? 'http://localhost:5173');
        } catch {
          ok = false;
        }
        if (!ok) return reply.status(403).send({ error: 'Forbidden', message: 'Origem não permitida' });
      } else if (origin === 'null') {
        return reply.status(403).send({ error: 'Forbidden', message: 'Origem não permitida' });
      }
    }
    // Só a API e a documentação dela têm dados; o front (HTML/JS/CSS) é público para mostrar a tela de login
    if (!path.startsWith('/api') && !path.startsWith('/docs')) return;
    if (PUBLIC.some((r) => r.test(path))) return;
    const a = await access(app.db, req);
    if (a === 'ok') return;
    return reply.status(401).send(
      a === 'no-password'
        ? { error: 'Unauthorized', code: 'NO_PASSWORD', message: 'Acesso pela rede desativado. No computador do Flowdeck, defina uma senha em Dados → Acesso pela rede.' }
        : { error: 'Unauthorized', code: 'LOGIN_REQUIRED', message: 'Faça login para continuar.' },
    );
  });
}

function setSessionCookie(reply: FastifyReply, token: string | null) {
  const attrs = ['Path=/', 'HttpOnly', 'SameSite=Lax'];
  reply.header('Set-Cookie', token ? `${COOKIE}=${token}; Max-Age=${SESSION_DAYS * 86400}; ${attrs.join('; ')}` : `${COOKIE}=; Max-Age=0; ${attrs.join('; ')}`);
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
}

// Limite de tentativas de login por IP (proteção contra força bruta na rede)
const attempts = new Map<string, { n: number; until: number }>();
function tooMany(ip: string) {
  const a = attempts.get(ip);
  return !!a && a.n >= 5 && a.until > Date.now();
}
function fail(ip: string) {
  const a = attempts.get(ip);
  const fresh = !a || a.until < Date.now();
  attempts.set(ip, { n: fresh ? 1 : a!.n + 1, until: Date.now() + 5 * 60_000 });
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const opts = { schema: { tags: ['auth'] } };

  /** Pode mudar a senha/configurações: quem está no computador (sem exigir senha aqui) ou já logado. */
  const canManage = async (req: FastifyRequest) => (await access(db, req)) === 'ok';

  app.get('/auth/status', opts, async (req) => {
    const st = await status(db);
    const local = isLocalRequest(req);
    const authenticated = st.passwordSet ? await isAuthenticated(db, req) : false;
    const a = await access(db, req);
    return {
      passwordSet: st.passwordSet,
      requireLocal: st.requireLocal,
      local,
      authenticated,
      allowed: a === 'ok',
      reason: a === 'ok' ? null : a,
      lanAddresses: local || a === 'ok' ? lanAddresses() : [],
      apiHost: process.env.API_HOST ?? '127.0.0.1',
    };
  });

  app.post('/auth/login', opts, async (req, reply) => {
    const ip = clientIp(req);
    if (tooMany(ip)) return reply.status(429).send({ error: 'TooManyRequests', message: 'Muitas tentativas. Aguarde 5 minutos.' });
    const { password } = z.object({ password: z.string().max(200) }).parse(req.body);
    if (!(await verifyPassword(db, password))) {
      fail(ip);
      req.log.warn({ ip }, 'login com senha incorreta');
      return reply.status(401).send({ error: 'Unauthorized', message: 'Senha incorreta' });
    }
    attempts.delete(ip);
    setSessionCookie(reply, await createSessionToken(db));
    return { ok: true };
  });

  app.post('/auth/logout', opts, async (_req, reply) => {
    setSessionCookie(reply, null);
    return { ok: true };
  });

  app.put('/auth/password', opts, async (req, reply) => {
    if (!(await canManage(req))) return reply.status(401).send({ error: 'Unauthorized', message: 'Faça login para continuar.' });
    const body = z.object({ current: z.string().max(200).optional(), next: z.string().max(200) }).parse(req.body);
    await setPassword(db, body);
    invalidate();
    // Quem trocou a senha continua logado
    setSessionCookie(reply, await createSessionToken(db));
    return { ok: true };
  });

  app.delete('/auth/password', opts, async (req, reply) => {
    if (!isLocalRequest(req)) return reply.status(403).send({ error: 'Forbidden', message: 'Só é possível remover a senha no próprio computador.' });
    const { current } = z.object({ current: z.string().max(200) }).parse(req.body);
    await removePassword(db, current);
    invalidate();
    setSessionCookie(reply, null);
    return { ok: true };
  });

  app.put('/auth/require-local', opts, async (req, reply) => {
    if (!(await canManage(req))) return reply.status(401).send({ error: 'Unauthorized', message: 'Faça login para continuar.' });
    await setRequireLocal(db, z.object({ requireLocal: z.boolean() }).parse(req.body).requireLocal);
    invalidate();
    if (isLocalRequest(req)) setSessionCookie(reply, await createSessionToken(db));
    return { ok: true };
  });

  app.post('/auth/revoke', opts, async (req, reply) => {
    if (!(await canManage(req))) return reply.status(401).send({ error: 'Unauthorized', message: 'Faça login para continuar.' });
    await revokeSessions(db);
    invalidate();
    setSessionCookie(reply, await createSessionToken(db).catch(() => null));
    return { ok: true };
  });
};
