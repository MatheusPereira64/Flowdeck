import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Carrega o .env da raiz do monorepo, subindo diretórios a partir deste arquivo
 * (funciona tanto rodando via tsx quanto a partir de um bundle em apps/x/dist).
 */
/** Raiz do monorepo (onde está o pnpm-workspace.yaml), procurando a partir do cwd e deste arquivo. */
export function repoRoot(): string {
  for (const start of [process.cwd(), dirname(fileURLToPath(import.meta.url))]) {
    let dir = start;
    for (let i = 0; i < 8; i++) {
      if (existsSync(resolve(dir, 'pnpm-workspace.yaml'))) return dir;
      dir = resolve(dir, '..');
    }
  }
  return process.cwd();
}

/** Pasta dos anexos: ATTACHMENTS_DIR ou <raiz>/data/attachments. */
export function attachmentsDir(): string {
  loadEnv();
  return process.env.ATTACHMENTS_DIR ? resolve(process.env.ATTACHMENTS_DIR) : resolve(repoRoot(), 'data', 'attachments');
}

export function loadEnv(): void {
  if (process.env.DATABASE_URL) return;
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const candidate = resolve(dir, '.env');
    if (existsSync(candidate)) {
      config({ path: candidate, quiet: true });
      return;
    }
    dir = resolve(dir, '..');
  }
}

export function requireEnv(name: string): string {
  loadEnv();
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ${name} não definida (veja .env.example)`);
  return value;
}
