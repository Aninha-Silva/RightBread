import { expect, test, type Page } from '@playwright/test';
import { limparTabelas, poolDeTeste } from '../tests/helpers/banco';

const pool = poolDeTeste();

const BASE_MOCK = {
  semana_alvo: '2026-W51',
  dias_com_registro: 10,
  historico_suficiente: true,
  itens: [{ produto_id: 1, produto: 'Pão francês', base_semana: 70 }],
  totais: { base: 70 },
};

const PREVISAO_PENDENTE = {
  previsao_id: 42,
  semana_alvo: '2026-W51',
  status: 'pendente',
  evento: { descricao: null, efeito: 'nenhum', percentual: null },
  confianca_geral: 'media',
  itens: [
    {
      produto_id: 1,
      produto: 'Pão francês',
      base_semana: 70,
      quantidade_sugerida: 70,
      variacao_unidades: 0,
      variacao_percentual: 0,
      custo_estimado: 35,
      receita_potencial: 70,
      justificativa: 'Sem variação esperada.',
    },
  ],
  totais: {
    base: 70,
    sugerido: 70,
    variacao_unidades: 0,
    variacao_percentual: 0,
    custo_estimado: 35,
    receita_potencial: 70,
  },
};

const APROVACAO_RESPOSTA = { previsao_id: 42, status: 'aprovado' };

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

async function gerarEExibir(page: Page) {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );
  await page.route('**/previsao', (route) => {
    if (route.request().method() === 'POST') {
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PREVISAO_PENDENTE) });
    } else {
      route.continue();
    }
  });
  await irParaPrevisao(page);
  await page.getByRole('button', { name: /Gerar Previsão/ }).click();
  await page.getByRole('table').waitFor();
}

test('C6: aprovar plano muda badge para aprovado e exibe mensagem de sucesso', async ({ page }) => {
  await gerarEExibir(page);

  await page.route('**/previsoes/42/aprovar', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(APROVACAO_RESPOSTA) }),
  );

  await expect(page.getByText('Pendente')).toBeVisible();
  await page.getByRole('button', { name: /Aprovar Plano/ }).click();

  await expect(page.getByText('✓ Aprovado')).toBeVisible();
  await expect(page.getByText('Plano aprovado com sucesso!')).toBeVisible();
});

test('C6: botão aprovar some após aprovação bem-sucedida', async ({ page }) => {
  await gerarEExibir(page);

  await page.route('**/previsoes/42/aprovar', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(APROVACAO_RESPOSTA) }),
  );

  await page.getByRole('button', { name: /Aprovar Plano/ }).click();
  await expect(page.getByText('Plano aprovado com sucesso!')).toBeVisible();
  await expect(page.getByRole('button', { name: /Aprovar Plano/ })).toBeHidden();
});

test('C6: erro ao aprovar exibe mensagem de erro com botão de tentar de novo', async ({ page }) => {
  await gerarEExibir(page);

  await page.route('**/previsoes/42/aprovar', (route) => route.abort());

  await page.getByRole('button', { name: /Aprovar Plano/ }).click();

  await expect(page.getByText('Erro ao aprovar')).toBeVisible();
  await expect(page.getByText('Não foi possível conectar ao servidor')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
});
