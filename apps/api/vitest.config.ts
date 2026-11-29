import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Reaproveita o banco de teste do core (cria + migra)
    globalSetup: ['../../packages/core/test/global-setup.ts'],
    setupFiles: ['../../packages/core/test/env.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
