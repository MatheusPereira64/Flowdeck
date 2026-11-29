import { getTableColumns, getTableName, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Db } from '../db.js';
import { attachmentsDir, repoRoot } from '../env.js';
import { DomainError } from '../errors.js';
import * as s from '../schema.js';
import { getSetting, setSetting } from './settings.js';

/** Ordem de inserção respeitando as chaves estrangeiras (a exclusão usa a ordem inversa). */
const TABLES = {
  boards: s.boards,
  columns: s.columns,
  labels: s.labels,
  cards: s.cards,
  cardLabels: s.cardLabels,
  cardDependencies: s.cardDependencies,
  cardComments: s.cardComments,
  documents: s.documents,
  attachments: s.attachments,
  automations: s.automations,
  drawings: s.drawings,
  planTrees: s.planTrees,
  activity: s.activity,
  agents: s.agents,
  appSettings: s.appSettings,
  agentRoutines: s.agentRoutines,
  chatConversations: s.chatConversations,
  chatMessages: s.chatMessages,
  pendingActions: s.pendingActions,
} satisfies Record<string, PgTable>;
type TableName = keyof typeof TABLES;

export const BACKUP_FORMAT = 'flowdeck-backup';
export const BACKUP_VERSION = 1;

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  includesSecrets: boolean;
  counts: Partial<Record<TableName, number>>;
  tables: Partial<Record<TableName, Record<string, unknown>[]>>;
  /** Arquivos dos anexos em base64 (id → conteúdo) */
  files?: Record<string, string>;
};

/** Chaves de app_settings que pertencem a esta máquina e nunca são sobrescritas por um backup. */
const LOCAL_SETTINGS = new Set(['backup', 'backup_state', 'auth']);

const SECRET_KEY = /^(apiKey|passwordHash|password|secret|token)$/i;

/** Remove chaves de API/senhas de um objeto (recursivo). */
function stripSecrets(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripSecrets);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET_KEY.test(k)).map(([k, x]) => [k, stripSecrets(x)]));
  }
  return v;
}

/** Copia os segredos de `from` para `into` onde `into` não os tem. */
function mergeSecrets(into: unknown, from: unknown): unknown {
  if (!into || !from || typeof into !== 'object' || typeof from !== 'object' || Array.isArray(into)) return into;
  const out: Record<string, unknown> = { ...(into as Record<string, unknown>) };
  for (const [k, v] of Object.entries(from)) {
    if (SECRET_KEY.test(k) && out[k] === undefined) out[k] = v;
    else if (v && typeof v === 'object' && out[k] && typeof out[k] === 'object') out[k] = mergeSecrets(out[k], v);
  }
  return out;
}

export async function exportAll(db: Db, opts: { includeSecrets?: boolean; includeFiles?: boolean } = {}): Promise<Backup> {
  const tables: Backup['tables'] = {};
  const counts: Backup['counts'] = {};
  for (const [name, table] of Object.entries(TABLES) as [TableName, PgTable][]) {
    let rows = (await db.select().from(table)) as Record<string, unknown>[];
    if (name === 'appSettings') {
      rows = rows.filter((r) => !LOCAL_SETTINGS.has(r.key as string));
      if (!opts.includeSecrets) rows = rows.map((r) => ({ ...r, value: stripSecrets(r.value) }));
    }
    tables[name] = rows;
    counts[name] = rows.length;
  }
  let files: Record<string, string> | undefined;
  if (opts.includeFiles !== false) {
    files = {};
    for (const a of tables.attachments ?? []) {
      try {
        files[a.id as string] = (await readFile(join(attachmentsDir(), a.id as string))).toString('base64');
      } catch {
        /* arquivo ausente: o anexo vai sem conteúdo */
      }
    }
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), includesSecrets: !!opts.includeSecrets, counts, tables, files };
}

export function encodeBackup(b: Backup) {
  return gzipSync(Buffer.from(JSON.stringify(b)), { level: 6 });
}

/** Aceita .json ou .json.gz */
export function decodeBackup(buf: Buffer): Backup {
  let text: string;
  try {
    text = (buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf).toString('utf8');
  } catch {
    throw new DomainError('Arquivo de backup corrompido');
  }
  let data: Backup;
  try {
    data = JSON.parse(text);
  } catch {
    throw new DomainError('O arquivo não é um backup do Flowdeck (JSON inválido)');
  }
  if (data?.format !== BACKUP_FORMAT || typeof data.tables !== 'object') throw new DomainError('O arquivo não é um backup do Flowdeck');
  if (data.version > BACKUP_VERSION) throw new DomainError('Backup de uma versão mais nova do Flowdeck: atualize o app antes de restaurar');
  return data;
}

/** JSON → tipos do banco (datas em texto viram Date). */
function revive(table: PgTable, row: Record<string, unknown>) {
  const cols = getTableColumns(table);
  const out: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(cols)) {
    if (!(key in row)) continue;
    const v = row[key];
    out[key] = v != null && col.columnType === 'PgTimestamp' && typeof v === 'string' ? new Date(v) : v;
  }
  return out;
}

/**
 * Restaura um backup SUBSTITUINDO todos os dados atuais (numa transação: ou tudo, ou nada).
 * Chaves de API atuais são mantidas quando o backup não as contém.
 */
export async function restoreAll(db: Db, backup: Backup) {
  const currentSettings = await db.select().from(s.appSettings);
  const names = Object.keys(TABLES) as TableName[];
  await db.transaction(async (tx) => {
    // TRUNCATE de todas as tabelas de uma vez (respeita FKs com CASCADE)
    const list = names.map((n) => `"${getTableName(TABLES[n])}"`).join(', ');
    await tx.execute(sql.raw(`TRUNCATE ${list} RESTART IDENTITY CASCADE`));
    for (const name of names) {
      const table = TABLES[name];
      let rows = (backup.tables[name] ?? []).map((r) => revive(table, r));
      if (name === 'appSettings') {
        // Configurações desta instalação (backup, senha de acesso) não vêm do arquivo
        rows = rows.filter((r) => !LOCAL_SETTINGS.has(r.key as string));
        rows = rows.map((r) => {
          const cur = currentSettings.find((c) => c.key === r.key);
          return cur ? { ...r, value: mergeSecrets(r.value, cur.value) } : r;
        });
        // Configurações que o backup não tem (ex.: senha do app) continuam como estão
        for (const cur of currentSettings) if (!rows.some((r) => r.key === cur.key)) rows.push(cur as Record<string, unknown>);
      }
      for (let i = 0; i < rows.length; i += 500) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await tx.insert(table).values(rows.slice(i, i + 500) as any);
      }
    }
  });
  // Arquivos dos anexos
  let restoredFiles = 0;
  if (backup.files) {
    await mkdir(attachmentsDir(), { recursive: true });
    for (const [id, b64] of Object.entries(backup.files)) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
      await writeFile(join(attachmentsDir(), id), Buffer.from(b64, 'base64'));
      restoredFiles++;
    }
  }
  const counts = Object.fromEntries(names.map((n) => [n, backup.tables[n]?.length ?? 0]));
  return { counts, restoredFiles };
}

// ───────────── Backups automáticos ─────────────

export type BackupSettings = { enabled: boolean; intervalHours: number; keep: number; includeSecrets: boolean };
const DEFAULTS: BackupSettings = { enabled: true, intervalHours: 24, keep: 14, includeSecrets: false };
const BACKUP_KEY = 'backup';

export function backupsDir() {
  return process.env.BACKUP_DIR ? resolve(process.env.BACKUP_DIR) : resolve(repoRoot(), 'data', 'backups');
}

export async function getBackupSettings(db: Db): Promise<BackupSettings> {
  return { ...DEFAULTS, ...((await getSetting<Partial<BackupSettings>>(db, BACKUP_KEY)) ?? {}) };
}

export async function saveBackupSettings(db: Db, patch: Partial<BackupSettings>) {
  const cur = await getBackupSettings(db);
  const next: BackupSettings = {
    enabled: patch.enabled ?? cur.enabled,
    intervalHours: Math.min(Math.max(Math.round(patch.intervalHours ?? cur.intervalHours), 1), 24 * 30),
    keep: Math.min(Math.max(Math.round(patch.keep ?? cur.keep), 1), 365),
    includeSecrets: patch.includeSecrets ?? cur.includeSecrets,
  };
  await setSetting(db, BACKUP_KEY, next);
  return next;
}

const FILE_RE = /^flowdeck-\d{4}-\d{2}-\d{2}_\d{4}(-\d+)?\.json\.gz$/;

export async function listBackups() {
  let names: string[];
  try {
    names = await readdir(backupsDir());
  } catch {
    return [];
  }
  const files = await Promise.all(
    names.filter((n) => FILE_RE.test(n)).map(async (name) => {
      const st = await stat(join(backupsDir(), name));
      return { name, size: st.size, createdAt: st.mtime.toISOString() };
    }),
  );
  return files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function backupPath(name: string) {
  if (!FILE_RE.test(name)) throw new DomainError('Nome de backup inválido');
  return join(backupsDir(), name);
}

/** Grava um backup em data/backups e apaga os mais antigos além do limite. */
export async function runBackup(db: Db, opts: { reason?: string } = {}) {
  const cfg = await getBackupSettings(db);
  const data = encodeBackup(await exportAll(db, { includeSecrets: cfg.includeSecrets }));
  await mkdir(backupsDir(), { recursive: true });
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  let name = `flowdeck-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json.gz`;
  const existing = new Set((await listBackups()).map((b) => b.name));
  for (let i = 2; existing.has(name); i++) name = name.replace(/(-\d+)?\.json\.gz$/, `-${i}.json.gz`);
  await writeFile(join(backupsDir(), name), data);
  const all = await listBackups();
  for (const old of all.slice(cfg.keep)) await rm(join(backupsDir(), old.name), { force: true });
  await setSetting(db, 'backup_state', { lastRunAt: d.toISOString(), lastFile: name, reason: opts.reason ?? 'manual' });
  return { name, size: data.length };
}

/** Verifica a cada 30 min se já passou o intervalo desde o último backup. */
export function startBackupScheduler(db: Db, log: { info: (m: string) => void; error: (o: unknown, m: string) => void }) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const cfg = await getBackupSettings(db);
      if (!cfg.enabled) return;
      const last = (await listBackups())[0];
      const due = !last || Date.now() - new Date(last.createdAt).getTime() >= cfg.intervalHours * 3_600_000;
      if (due) {
        const r = await runBackup(db, { reason: 'automático' });
        log.info(`backup automático salvo: ${r.name}`);
      }
    } catch (err) {
      log.error({ err }, 'falha no backup automático');
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 60_000);
  const timer = setInterval(tick, 30 * 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

// ───────────── Markdown ─────────────

const fmtDate = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const PRI: Record<string, string> = { urgent: '🔴 urgente', high: '🟠 alta', medium: '🟡 média', low: '🔵 baixa', none: '' };

/** Quadro em Markdown: uma seção por coluna, cards como itens de lista com datas, etiquetas e checklist. */
export function boardToMarkdown(board: {
  name: string;
  description?: string | null;
  labels: { id: string; name: string }[];
  columns: { name: string; isDone: boolean; cards: { title: string; description: string; priority: string; startDate: unknown; dueDate: unknown; completedAt: unknown; labelIds: string[]; checklist: { text: string; done: boolean }[] }[] }[];
}) {
  const labels = new Map(board.labels.map((l) => [l.id, l.name]));
  const out = [`# ${board.name}`, ''];
  if (board.description) out.push(board.description, '');
  out.push(`_Exportado do Flowdeck em ${fmtDate(new Date())}_`, '');
  for (const col of board.columns) {
    out.push(`## ${col.name} (${col.cards.length})`, '');
    if (!col.cards.length) out.push('_vazia_', '');
    for (const c of col.cards) {
      const done = !!c.completedAt || col.isDone;
      const meta = [
        PRI[c.priority],
        c.startDate || c.dueDate ? `📅 ${c.startDate ? `${fmtDate(c.startDate as string)} → ` : ''}${fmtDate(c.dueDate as string)}` : '',
        ...c.labelIds.map((id) => (labels.get(id) ? `#${labels.get(id)!.replace(/\s+/g, '-')}` : '')),
      ].filter(Boolean);
      out.push(`- [${done ? 'x' : ' '}] **${c.title}**${meta.length ? ` — ${meta.join(' · ')}` : ''}`);
      if (c.description.trim()) out.push(...c.description.trim().split('\n').map((l) => `  > ${l}`));
      for (const i of c.checklist) out.push(`  - [${i.done ? 'x' : ' '}] ${i.text}`);
    }
    out.push('');
  }
  return out.join('\n');
}
