import { defineConfig } from 'vitest/config';

// Testes de unidade e integração (tests/). Evals têm configuração própria.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
