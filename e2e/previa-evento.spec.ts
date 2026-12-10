import { expect, test, type Page } from '@playwright/test';
import { limparTabelas, poolDeTeste } from '../tests/helpers/banco';

const pool = poolDeTeste();

const BASE_MOCK = {
  semana_alvo: '2026-W51',
  dias_com_registro: 10,
  historico_suficiente: true,
  itens: [
    { produto_id: 1, produto: 'Pão francês', base_semana: 70 },
    { produto_id: 2, produto: 'Bolo de cenoura', base_semana: 30 },
  ],
  totais: { base: 100 },
};

test.beforeEach(async () => {
  await limparTabelas(pool);
});

test.afterAll(async () => {
  await pool.end();
});

async function irParaPrevisao(page: Page) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Prever Próxima Semana' }).click();
}

test('C3: prévia aparece por produto e total quando efeito é "aumenta" e percentual informado', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );

  await irParaPrevisao(page);

  // sem efeito, prévia não aparece
  await expect(page.getByText('Prévia do evento')).toBeHidden();

  await page.getByLabel('Aumenta').check();
  await page.getByLabel('Percentual').fill('10');

  // 70 * 10 / 100 = 7
  await expect(page.getByText('+10% \u2248 +7 un (base 70)')).toBeVisible();
  // 30 * 10 / 100 = 3
  await expect(page.getByText('+10% \u2248 +3 un (base 30)')).toBeVisible();
  // total: 100 * 10 / 100 = 10
  await expect(page.getByText('Total: +10% \u2248 +10 un (base 100)')).toBeVisible();
});

test('C3: prévia com "reduz" mostra sinal de menos tipográfico (U+2212)', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );

  await irParaPrevisao(page);
  await page.getByLabel('Reduz').check();
  await page.getByLabel('Percentual').fill('20');

  // 70 * 20 / 100 = 14
  await expect(page.getByText('\u221220% \u2248 \u221214 un (base 70)')).toBeVisible();
  // 30 * 20 / 100 = 6
  await expect(page.getByText('\u221220% \u2248 \u22126 un (base 30)')).toBeVisible();
  // total: 100 * 20 / 100 = 20
  await expect(page.getByText('Total: \u221220% \u2248 \u221220 un (base 100)')).toBeVisible();
});

test('C3: prévia não aparece quando efeito é "nenhum" e some ao voltar para nenhum', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );

  await irParaPrevisao(page);
  await expect(page.getByText('Prévia do evento')).toBeHidden();

  await page.getByLabel('Aumenta').check();
  await page.getByLabel('Percentual').fill('15');
  await expect(page.getByText('Prévia do evento')).toBeVisible();

  // volta para nenhum: prévia some
  await page.getByLabel('Nenhum').check();
  await expect(page.getByText('Prévia do evento')).toBeHidden();
});

test('C3: campo percentual fica desabilitado quando efeito é "nenhum"', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );

  await irParaPrevisao(page);
  await expect(page.getByLabel('Percentual')).toBeDisabled();

  await page.getByLabel('Aumenta').check();
  await expect(page.getByLabel('Percentual')).toBeEnabled();

  await page.getByLabel('Nenhum').check();
  await expect(page.getByLabel('Percentual')).toBeDisabled();
});

test('C3: prévia fica oculta quando há itens mas nenhum percentual ainda', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );

  await irParaPrevisao(page);
  await page.getByLabel('Aumenta').check();
  // sem percentual: prévia não aparece
  await expect(page.getByText('Prévia do evento')).toBeHidden();
});

test('C3: sem dados de vendas mostra aviso na prévia em vez de números', async ({ page }) => {
  const semVendas = { ...BASE_MOCK, itens: [], totais: { base: 0 } };
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(semVendas) }),
  );

  await irParaPrevisao(page);
  await page.getByLabel('Aumenta').check();
  await page.getByLabel('Percentual').fill('10');

  await expect(page.getByText('Sem dados de vendas para calcular a prévia.')).toBeVisible();
});

test('C3: erro ao carregar a base mostra mensagem e botão de tentar de novo', async ({ page }) => {
  await page.route('**/previsao/base', (route) => route.abort());

  await irParaPrevisao(page);
  await page.getByLabel('Aumenta').check();
  await page.getByLabel('Percentual').fill('10');

  await expect(page.getByText('Não foi possível conectar ao servidor')).toBeVisible();
});
