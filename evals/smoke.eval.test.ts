import { expect, test } from 'vitest';

// Teste de infraestrutura: confirma que o runner de evals está configurado. Não é uma das 7 evals.
test('infra: smoke', () => {
  expect(1 + 1).toBe(2);
});
