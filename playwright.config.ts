import { defineConfig, devices } from '@playwright/test';

/**
 * Teste de ponta a ponta: sobe a API servindo o front buildado num banco só de teste.
 * Antes: `pnpm --filter @kanban/web build`. Rodar: `pnpm test:e2e`.
 */
const PORT = 3399;
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://kanban:kanban@localhost:5434/kanban_e2e';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Manaus',
    // Usa um Chrome já instalado se informado (ex.: PW_CHROME=/usr/bin/google-chrome)
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  globalSetup: './tests/e2e/global-setup.ts',
  webServer: {
    command: `pnpm --filter @kanban/api exec tsx src/server.ts --serve-web`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    // O Playwright sobe o webServer antes do globalSetup, que é quem cria e migra o banco de e2e:
    // sem AUTO_MIGRATE=false a API tentaria migrar um banco que ainda não existe e não subiria.
    env: { DATABASE_URL, API_PORT: String(PORT), API_HOST: '127.0.0.1', WEB_ORIGIN: `http://127.0.0.1:${PORT}`, AUTO_MIGRATE: 'false' },
  },
});
