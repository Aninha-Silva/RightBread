import { expect, test, type Page } from '@playwright/test';
import { limparTabelas, poolDeTeste } from '../tests/helpers/banco';

const pool = poolDeTeste();

const BASE_SUFICIENTE = {
  semana_alvo: '2026-W51',
  dias_com_registro: 10,
  historico_suficiente: true,
  itens: [{ produto_id: 1, produto: 'Pão francês', base_semana: 70 }],
  totais: { base: 70 },
};

const BASE_INSUFICIENTE = {
  semana_alvo: '2026-W51',
  dias_com_registro: 3,
  historico_suficiente: false,
  itens: [],
  totais: { base: 0 },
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

test('C7: botão gerar fica desabilitado quando histórico é insuficiente', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_INSUFICIENTE) }),
  );

  await irParaPrevisao(page);

  await expect(page.getByRole('button', { name: /Gerar Previsão/ })).toBeDisabled();
});

test('C7: aviso de histórico insuficiente exibe quantidade de dias registrados', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_INSUFICIENTE) }),
  );

  await irParaPrevisao(page);

  await expect(page.getByText('Histórico insuficiente')).toBeVisible();
  await expect(page.getByText(/3 de 7 dias/)).toBeVisible();
});

test('C7: botão gerar fica habilitado quando histórico é suficiente', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_SUFICIENTE) }),
  );

  await irParaPrevisao(page);

  await expect(page.getByRole('button', { name: /Gerar Previsão/ })).toBeEnabled();
});
