import { defineConfig } from 'vitest/config';

// Evals (evals/). As evals live usam o provedor real, então rodam em sequência.
// As determinísticas usam o cliente fake e o banco de teste, que o globalSetup migra.
export default defineConfig({
  test: {
    include: ['evals/**/*.eval.test.ts'],
    environment: 'node',
    globalSetup: ['tests/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 120_000,
  },
});
