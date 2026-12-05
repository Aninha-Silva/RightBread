import { expect, test } from 'vitest';

// Teste de infraestrutura: confirma que o runner está configurado. Não cobre critério C#.
test('infra: smoke', () => {
  expect(1 + 1).toBe(2);
});
