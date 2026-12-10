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

const PREVISAO_PENDENTE = {
  previsao_id: 1,
  semana_alvo: '2026-W51',
  status: 'pendente',
  evento: { descricao: null, efeito: 'nenhum', percentual: null },
  confianca_geral: 'alta',
  itens: [
    {
      produto_id: 1,
      produto: 'Pão francês',
      base_semana: 70,
      quantidade_sugerida: 77,
      variacao_unidades: 7,
      variacao_percentual: 10,
      custo_estimado: 35,
      receita_potencial: 77,
      justificativa: 'Tendência de alta moderada.',
    },
    {
      produto_id: 2,
      produto: 'Bolo de cenoura',
      base_semana: 30,
      quantidade_sugerida: 33,
      variacao_unidades: 3,
      variacao_percentual: 10,
      custo_estimado: 99,
      receita_potencial: 165,
      justificativa: null,
    },
  ],
  totais: {
    base: 100,
    sugerido: 110,
    variacao_unidades: 10,
    variacao_percentual: 10,
    custo_estimado: 134,
    receita_potencial: 242,
  },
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

async function gerarPrevisao(page: Page, previsaoMock = PREVISAO_PENDENTE) {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );
  await page.route('**/previsao', (route) => {
    if (route.request().method() === 'POST') {
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(previsaoMock) });
    } else {
      route.continue();
    }
  });
  await irParaPrevisao(page);
  await page.getByRole('button', { name: /Gerar Previsão/ }).click();
  await page.getByRole('table').waitFor();
}

test('C4: gerar previsão sem evento exibe tabela com itens e linha de totais', async ({ page }) => {
  await gerarPrevisao(page);

  await expect(page.getByText('Resultado da previsão')).toBeVisible();
  await expect(page.getByText('Pão francês')).toBeVisible();
  await expect(page.getByText('Bolo de cenoura')).toBeVisible();

  // variacao: formatarVariacao(10, 7) → '+10% (+7)' na linha do Pão francês
  const linhaPao = page.getByRole('row', { name: /Pão francês/ });
  await expect(linhaPao.getByText('+10% (+7)')).toBeVisible();
  // quantidade sugerida (exact evita match em "R$ 77,00")
  await expect(linhaPao.getByRole('cell', { name: '77', exact: true })).toBeVisible();
  // justificativa
  await expect(page.getByText('Tendência de alta moderada.')).toBeVisible();
  // célula vazia de justificativa do total
  const dashes = page.getByRole('cell', { name: '—' });
  await expect(dashes.first()).toBeVisible();
  // linha de total
  await expect(page.getByText('Total')).toBeVisible();
});

test('C4: gerar previsão exibe badge de confiança e semana formatada', async ({ page }) => {
  await gerarPrevisao(page);

  await expect(page.getByText('Confiança geral: Alta')).toBeVisible();
  await expect(page.getByText('Semana 51 de 2026')).toBeVisible();
  await expect(page.getByText('Pendente')).toBeVisible();
});

test('C4: gerar previsão com evento mostra descrição no cabeçalho do resultado', async ({ page }) => {
  const previsaoComEvento = {
    ...PREVISAO_PENDENTE,
    evento: { descricao: 'Festa junina', efeito: 'aumenta', percentual: 10 },
  };
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );
  await page.route('**/previsao', (route) => {
    if (route.request().method() === 'POST') {
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(previsaoComEvento) });
    } else {
      route.continue();
    }
  });
  await irParaPrevisao(page);
  await page.getByLabel('Descrição').fill('Festa junina');
  await page.getByRole('button', { name: /Gerar Previsão/ }).click();
  await page.getByRole('table').waitFor();

  await expect(page.getByText(/Festa junina/)).toBeVisible();
});

test('C4: erro ao gerar previsão exibe mensagem de erro com botão de tentar de novo', async ({ page }) => {
  await page.route('**/previsao/base', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASE_MOCK) }),
  );
  await page.route('**/previsao', (route) => {
    if (route.request().method() === 'POST') {
      route.abort();
    } else {
      route.continue();
    }
  });
  await irParaPrevisao(page);
  await page.getByRole('button', { name: /Gerar Previsão/ }).click();

  await expect(page.getByText('Erro ao gerar previsão')).toBeVisible();
  await expect(page.getByText('Não foi possível conectar ao servidor')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
});
