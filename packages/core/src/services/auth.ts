import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from '../db.js';
import { DomainError } from '../errors.js';
import { getSetting, setSetting } from './settings.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

/** Fica em app_settings('auth') — nunca vai para backups nem para a API. */
export type AuthSettings = {
  passwordHash?: string; // scrypt$<salt b64>$<hash b64>
  secret?: string; // assina os cookies de sessão; trocar = derrubar todas as sessões
  requireLocal?: boolean; // pedir senha também neste computador
  updatedAt?: string;
};

const KEY = 'auth';
export const SESSION_DAYS = 30;

async function getAuth(db: Db): Promise<AuthSettings> {
  return (await getSetting<AuthSettings>(db, KEY)) ?? {};
}

async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function checkHash(pw: string, stored: string) {
  const [alg, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(pw, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

export async function getAuthStatus(db: Db) {
  const a = await getAuth(db);
  return { passwordSet: !!a.passwordHash, requireLocal: !!a.requireLocal };
}

export async function verifyPassword(db: Db, pw: string) {
  const a = await getAuth(db);
  return !!a.passwordHash && (await checkHash(pw, a.passwordHash));
}

/** Define/troca a senha. Se já existe uma, exige a atual. Troca o segredo (derruba sessões antigas). */
export async function setPassword(db: Db, input: { current?: string; next: string }) {
  const a = await getAuth(db);
  if (a.passwordHash && !(input.current && (await checkHash(input.current, a.passwordHash)))) throw new DomainError('Senha atual incorreta');
  if (input.next.length < 6) throw new DomainError('A senha precisa ter pelo menos 6 caracteres');
  if (input.next.length > 200) throw new DomainError('Senha longa demais');
  await setSetting(db, KEY, { ...a, passwordHash: await hashPassword(input.next), secret: randomBytes(32).toString('base64url'), updatedAt: new Date().toISOString() });
}

export async function removePassword(db: Db, current: string) {
  const a = await getAuth(db);
  if (!a.passwordHash || !(await checkHash(current, a.passwordHash))) throw new DomainError('Senha atual incorreta');
  await setSetting(db, KEY, { requireLocal: false, updatedAt: new Date().toISOString() });
}

export async function setRequireLocal(db: Db, requireLocal: boolean) {
  const a = await getAuth(db);
  if (requireLocal && !a.passwordHash) throw new DomainError('Defina uma senha antes');
  await setSetting(db, KEY, { ...a, requireLocal });
}

/** Invalida todas as sessões abertas (outros aparelhos). */
export async function revokeSessions(db: Db) {
  const a = await getAuth(db);
  if (!a.passwordHash) return;
  await setSetting(db, KEY, { ...a, secret: randomBytes(32).toString('base64url') });
}

const sign = (secret: string, payload: string) => createHmac('sha256', secret).update(payload).digest('base64url');

/** Token de sessão: `<expira em ms>.<hmac>` */
export async function createSessionToken(db: Db) {
  const a = await getAuth(db);
  if (!a.secret) throw new DomainError('Sem senha definida');
  const exp = String(Date.now() + SESSION_DAYS * 86_400_000);
  return `${exp}.${sign(a.secret, exp)}`;
}

export async function verifySessionToken(db: Db, token: string | undefined) {
  if (!token) return false;
  const a = await getAuth(db);
  if (!a.secret) return false;
  const [exp, mac] = token.split('.');
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const expected = Buffer.from(sign(a.secret, exp));
  const got = Buffer.from(mac);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
