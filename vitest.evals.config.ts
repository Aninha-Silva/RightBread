import { defineConfig } from 'vitest/config';

// Evals (evals/). As evals live usam o provedor real, então rodam em sequência.
export default defineConfig({
  test: {
    include: ['evals/**/*.eval.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 120_000,
  },
});
