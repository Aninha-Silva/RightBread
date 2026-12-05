import { expect, test } from '@playwright/test';

// Teste de infraestrutura: confirma que o Playwright está configurado. Não cobre critério C#.
test('infra: smoke', () => {
  expect(1 + 1).toBe(2);
});
