import { defineConfig } from 'vitest/config';

// Testes de unidade e integração (tests/). Evals têm configuração própria.
// Todos compartilham um banco de teste, então os arquivos rodam em sequência.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
